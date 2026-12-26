"""VRAM manager for a single consumer GPU (RTX 3080 10 GB in the reference setup).

Every model is wrapped in a `Managed` object that knows how to load itself into CPU RAM, move to the GPU and
back, and how big it is. `manager.use(model, work_gb)` makes sure the model sits on the GPU with `work_gb` of
head-room for activations, evicting other (unpinned) models to CPU RAM - lowest priority, least recently used
first - and finally dropping models from RAM when the RAM budget is exceeded.

Why proactive budgeting: on Windows (WDDM) the NVIDIA driver silently spills to shared system memory when
VRAM runs out instead of raising OOM, which makes everything 10-50x slower. So we keep a safety margin
(the desktop and the app's own WebGL canvas also live on this GPU).

Threading: placement decisions are serialised by one manager lock. Each model additionally has its own
inference lock, so e.g. a SAM click can run while an image is being generated, as long as both fit. The slow
parts - reading weights from disk (up to 30 s) and copying them to the GPU (up to ~5 s) - run without the
manager lock; a model being copied is in state 'moving' and its remaining bytes count as taken.
"""
from __future__ import annotations

import contextlib
import gc
import logging
import threading
import time
from typing import Iterator

import torch

log = logging.getLogger("ccc.vram")

GB = 1024 ** 3


def cuda_ok() -> bool:
    return torch.cuda.is_available()


def device() -> torch.device:
    return torch.device("cuda" if cuda_ok() else "cpu")


#: Held while a model is built. The libraries switch settings of the whole program for that moment (parameters without memory):
#: a second model built beside it came out empty, and stayed so until the helper was started again.
build_lock = threading.RLock()

_hi_stream = None
_hi_lock = threading.Lock()


def interactive():
    """Context: GPU work of this thread goes to a high-priority, non-blocking CUDA stream.

    Without it every thread launches onto the same default stream, so a click on the cutting mat queues
    behind the hundreds of kernels an image generation has already enqueued (measured: clicks 3-5 s during
    generation instead of ~0.1 s). On its own stream - with priority - the click's kernels are scheduled as
    soon as SMs free up. Used for everything the user waits on interactively: segmentation, matting."""
    global _hi_stream
    if not cuda_ok():
        return contextlib.nullcontext()
    if _hi_stream is None:
        with _hi_lock:
            if _hi_stream is None:
                _hi_stream = torch.cuda.Stream(priority=-5)  # clamped to the device's highest priority
    return torch.cuda.stream(_hi_stream)


class Managed:
    """Base class for a model the manager can place. Subclasses implement _load/_to/_unload."""

    name = "model"
    title = "model"
    priority = 0          # higher = evicted later
    weights_gb = 1.0      # VRAM taken by weights when on the GPU (estimate, refined after first move)
    ram_gb = 1.0          # CPU RAM taken when parked on CPU
    gpu_capable = True
    shadowed = False      # True if a RAM copy is kept while on the GPU (generators)
    builds_itself = False  # True if _load takes build_lock by itself, only for the short part that needs it
    # Park on the CPU after this many idle seconds (None = stay). The browser's WebGL canvas shares the GPU:
    # a 5 GB generator idling on it pushes the app's textures into slow shared memory.
    idle_park_s: float | None = None

    def __init__(self) -> None:
        self.lock = threading.RLock()      # inference lock
        self.load_lock = threading.Lock()  # serialises loading this model into RAM
        self.state = "unloaded"            # unloaded | cpu | moving (cpu -> gpu copy in flight) | gpu
        self.last_used = 0.0
        self.pins = 0
        self.pinners: dict[int, int] = {}  # thread id -> pin count
        self.error: str | None = None
        self.load_seconds: float | None = None
        self.loading = False               # True while the weights are being read into RAM (health shows it)
        # set while state == "moving" (weights being copied to the GPU without the manager lock)
        self.move_base = 0                 # torch.cuda.memory_allocated() when the copy started
        self.move_work_gb = 0.0            # activation head-room the mover's caller asked for
        self.move_tid: int | None = None

    # --- to implement ---------------------------------------------------------------------------
    def _load(self) -> None:  # load weights into CPU RAM
        raise NotImplementedError

    def _to(self, dev: torch.device) -> None:
        raise NotImplementedError

    def _unload(self) -> None:
        raise NotImplementedError

    # --- helpers --------------------------------------------------------------------------------
    @property
    def loaded(self) -> bool:
        return self.state != "unloaded"

    @property
    def on_gpu(self) -> bool:
        return self.state == "gpu"

    def on_evicted(self) -> None:  # hook: e.g. move caches to CPU
        pass


class VramManager:
    def __init__(self, safety_gb: float = 0.7, ram_budget_gb: float | None = None) -> None:
        self.lock = threading.RLock()
        self.cond = threading.Condition(self.lock)  # notified whenever a model is unpinned
        self.wait_s = 90.0                          # max wait for other requests' models to free the GPU
        self.models: dict[str, Managed] = {}
        self.safety_gb = safety_gb
        if ram_budget_gb is None:
            try:
                import psutil

                ram_budget_gb = min(20.0, 0.55 * psutil.virtual_memory().total / GB)
            except Exception:  # noqa: BLE001
                ram_budget_gb = 12.0
        self.ram_budget_gb = ram_budget_gb
        self.cap_bytes = 0
        self._hk_floor = 0  # memory_reserved() right after housekeeping's last empty_cache()

    def register(self, m: Managed) -> Managed:
        self.models[m.name] = m
        return m

    # --- memory accounting ----------------------------------------------------------------------
    def free_gb(self) -> float:
        """VRAM still available to this process (respecting the cap), minus what models that are being
        copied to the GPU right now will still allocate."""
        if not cuda_ok():
            return 0.0
        free, _total = torch.cuda.mem_get_info()
        alloc = torch.cuda.memory_allocated()
        avail = free + torch.cuda.memory_reserved() - alloc
        if self.cap_bytes:
            avail = min(avail, self.cap_bytes - alloc)
        return max(0.0, avail / GB - self._pending_gb(alloc))

    def _pending_gb(self, alloc: int | None = None) -> float:
        """GB that in-flight moves (state 'moving', copied without the manager lock) have yet to allocate,
        plus the activation head-room their callers asked for."""
        movers = [m for m in self.models.values() if m.state == "moving"]
        if not movers:
            return 0.0
        if alloc is None:
            alloc = torch.cuda.memory_allocated()
        tot = 0.0
        for m in movers:
            done = max(0, alloc - m.move_base) / GB
            tot += max(0.0, m.weights_gb - done) + m.move_work_gb
        return tot

    def total_gb(self) -> float:
        if not cuda_ok():
            return 0.0
        return torch.cuda.mem_get_info()[1] / GB

    def stats(self) -> dict:
        d: dict = {"models": {k: m.state for k, m in self.models.items()}}
        if cuda_ok():
            free, total = torch.cuda.mem_get_info()
            d.update(
                total_gb=round(total / GB, 2),
                free_gb=round(free / GB, 2),
                allocated_gb=round(torch.cuda.memory_allocated() / GB, 2),
                reserved_gb=round(torch.cuda.memory_reserved() / GB, 2),
                peak_gb=round(torch.cuda.max_memory_allocated() / GB, 2),
            )
        return d

    def _ram_used_gb(self) -> float:
        # shadowed models (generators) keep their RAM copy while on the GPU too
        return sum(m.ram_gb for m in self.models.values()
                   if m.state in ("cpu", "moving") or (m.state == "gpu" and m.shadowed))

    @staticmethod
    def _sys_ram_low() -> bool:
        try:
            import psutil

            vm = psutil.virtual_memory()
            return vm.available < max(3 * GB, 0.1 * vm.total)
        except Exception:  # noqa: BLE001
            return False

    # --- placement ------------------------------------------------------------------------------
    def _evict_candidates(self, keep: Managed) -> list[Managed]:
        c = [m for m in self.models.values() if m is not keep and m.on_gpu and m.pins == 0]
        c.sort(key=lambda m: (m.priority, m.last_used))
        return c

    def _park(self, m: Managed) -> None:
        t0 = time.time()
        with m.lock:
            m._to(torch.device("cpu"))
            m.state = "cpu"
            m.on_evicted()
        log.info("parked %s on CPU (%.2fs)", m.name, time.time() - t0)

    def _drop(self, m: Managed) -> None:
        with m.lock:
            m._unload()
            m.state = "unloaded"
        gc.collect()
        log.info("unloaded %s from RAM", m.name)

    def _trim_ram(self, keep: Managed) -> None:
        """Drops models from RAM (lowest priority / least recently used first) while over the RAM budget or
        while the system is short of RAM (then only the big generators are dropped)."""
        while True:
            over = self._ram_used_gb() > self.ram_budget_gb
            if not over and not self._sys_ram_low():
                return
            cands = [m for m in self.models.values() if m is not keep and m.pins == 0
                     and (m.state == "cpu" or (m.state == "gpu" and m.shadowed))
                     and (over or m.ram_gb >= 2.0)]
            if not cands:
                return
            cands.sort(key=lambda m: (m.priority, m.last_used))
            victim = cands[0]
            if victim.state == "gpu":
                self._park(victim)
            self._drop(victim)

    def _pinned_by_others(self, keep: Managed | None) -> list[Managed]:
        """Models other requests hold on the GPU (in use, or being copied there) - worth waiting for."""
        me = threading.get_ident()
        return [x for x in self.models.values()
                if x is not keep and ((x.on_gpu and x.pins > 0 and any(t != me for t in x.pinners))
                                      or (x.state == "moving" and x.move_tid != me))]

    def make_room(self, need_gb: float, keep: Managed | None = None, quiet: bool = False) -> bool:
        """Evicts unpinned models until `need_gb` (+ safety) is free. Returns True if it fits."""
        with self.lock:
            if not cuda_ok():
                return False
            if self.free_gb() >= need_gb + self.safety_gb:
                return True
            for victim in self._evict_candidates(keep):  # type: ignore[arg-type]
                self._park(victim)
                torch.cuda.empty_cache()
                if self.free_gb() >= need_gb + self.safety_gb:
                    break
            torch.cuda.empty_cache()
            ok = self.free_gb() >= need_gb + self.safety_gb
            if not ok and not quiet:
                log.warning("VRAM tight: need %.2f GB + %.2f safety, free %.2f GB", need_gb, self.safety_gb,
                            self.free_gb())
            return ok

    def step_aside(self) -> None:
        """The big generators leave the GPU, unless one is at work. For jobs that use several small models one after another:
        with a generator beside them the card fills to the brim, and they ran 14 times slower (other programs need some of it
        too). A generator keeps its copy in RAM, so it is back in about 2 s."""
        with self.lock:
            for m in list(self.models.values()):
                if m.shadowed and m.on_gpu and m.pins == 0:
                    self._park(m)
            if cuda_ok():
                torch.cuda.empty_cache()

    def ensure_loaded(self, m: Managed) -> None:
        """Loads `m` into RAM. Loading (up to ~30 s for FLUX) runs WITHOUT the manager lock, so clicks and
        matting on other models keep working meanwhile."""
        if m.state != "unloaded":
            return
        with m.load_lock:
            if m.state != "unloaded":
                return
            t0 = time.time()
            m.loading = True
            try:
                with m.lock, (contextlib.nullcontext() if m.builds_itself else build_lock):
                    m._load()
            except Exception as e:
                m.error = f"{type(e).__name__}: {e}"
                raise
            finally:
                m.loading = False
            m.error = None
            m.load_seconds = time.time() - t0
            with self.lock:
                m.state = "cpu"
                m.last_used = time.time()
                log.info("loaded %s into RAM in %.1fs", m.name, m.load_seconds)
                self._trim_ram(keep=m)

    def ensure_gpu(self, m: Managed, work_gb: float = 0.0) -> bool:
        """Loads + moves `m` to the GPU with `work_gb` head-room. Returns False if it had to stay on CPU.
        Must not be called with the manager lock held (the copy deliberately runs without it)."""
        return self._acquire(m, work_gb, pin=False)

    def _pin(self, m: Managed, tid: int) -> None:
        m.pins += 1
        m.pinners[tid] = m.pinners.get(tid, 0) + 1

    def _acquire(self, m: Managed, work_gb: float, pin: bool) -> bool:
        """Makes `m` resident on the GPU (if possible) with `work_gb` head-room and, if `pin`, pins it for the
        calling thread - atomically with the residency check, so it cannot be evicted in between.

        The host->device copy of the weights (0.1 s for SAM, 2-5 s for SDXL) runs WITHOUT the manager lock:
        the model is marked 'moving' and its not-yet-copied bytes are counted as taken in free_gb(), so other
        requests (a click on the cutting mat while a generator moves in) keep being served meanwhile."""
        tid = threading.get_ident()
        while True:
            self.ensure_loaded(m)  # slow disk load; takes the manager lock only at the very end
            with self.lock:
                if m.state == "unloaded":  # dropped from RAM again (RAM trim) before we got the lock
                    continue
                if m.state == "moving":    # another request is copying it: wait for that copy
                    self.cond.wait(timeout=1.0)
                    continue
                if not cuda_ok() or not m.gpu_capable:
                    if pin:
                        self._pin(m, tid)
                    return False
                if m.state != "gpu":
                    self._room_or_wait(m.weights_gb + work_gb, m)  # may wait (lock released meanwhile)
                    if m.state != "cpu":
                        continue  # changed while we waited: re-evaluate
                else:
                    self._room_or_wait(work_gb, m)
                    if m.state != "gpu":
                        continue
                if m.state == "gpu":
                    if pin:
                        self._pin(m, tid)
                    return True
                # cpu -> gpu: start the copy (even if it does not fit: the 9 GB cap turns that into an OOM
                # -> HTTP 503 instead of silent WDDM paging)
                m.state = "moving"
                m.move_base = torch.cuda.memory_allocated()
                m.move_work_gb = work_gb
                m.move_tid = tid
            t0 = time.time()
            try:
                with m.lock:
                    m._to(torch.device("cuda"))
                    torch.cuda.current_stream().synchronize()  # weights complete before any stream uses them
            except BaseException:
                with self.lock:
                    try:
                        with m.lock:
                            m._to(torch.device("cpu"))  # roll a partial copy back
                    except Exception:  # noqa: BLE001
                        log.exception("could not roll %s back to the CPU", m.name)
                    m.state = "cpu"
                    m.move_tid = None
                    self.cond.notify_all()
                torch.cuda.empty_cache()
                raise
            with self.lock:
                moved = (torch.cuda.memory_allocated() - m.move_base) / GB
                # refine the size estimate - unless concurrent requests (allocating / freeing activations
                # meanwhile) obviously distorted the process-wide counter
                if 0.7 * m.weights_gb <= moved <= 1.4 * m.weights_gb:
                    m.weights_gb = moved
                m.state = "gpu"
                m.move_tid = None
                m.last_used = time.time()
                if pin:
                    self._pin(m, tid)
                self.cond.notify_all()
                log.info("moved %s to GPU (%.2f GB, %.2fs)", m.name, moved, time.time() - t0)
                return True

    def make_room_wait(self, need_gb: float, keep: Managed) -> bool:
        """Like make_room, but waits (bounded) for other requests' pinned models instead of overcommitting."""
        with self.lock:
            return self._room_or_wait(need_gb, keep)

    def _room_or_wait(self, need_gb: float, m: Managed) -> bool:
        """make_room; if that fails because models pinned by *other* requests (e.g. a running generation)
        hold the memory, wait for them to finish instead of overcommitting (-> OOM / WDDM paging)."""
        deadline = time.time() + self.wait_s
        waited = False
        while True:
            if self.make_room(need_gb, keep=m, quiet=True):
                if waited:
                    log.info("%s: GPU free after waiting", m.name)
                return True
            busy = self._pinned_by_others(m)
            left = deadline - time.time()
            if not busy or left <= 0:
                log.warning("VRAM tight for %s: need %.2f GB + %.2f safety, free %.2f GB%s", m.name, need_gb,
                            self.safety_gb, self.free_gb(), " (gave up waiting)" if busy else "")
                return False
            if not waited:
                log.info("%s: waiting for %s to finish", m.name, ", ".join(x.name for x in busy))
                waited = True
            self.cond.wait(timeout=min(2.0, left))

    @contextlib.contextmanager
    def use(self, m: Managed, work_gb: float = 0.5) -> Iterator[bool]:
        """Context: model on GPU (if possible), pinned against eviction, inference lock held.
        Yields True if on GPU."""
        tid = threading.get_ident()
        on_gpu = self._acquire(m, work_gb, pin=True)  # loads / copies without blocking other requests
        try:
            with m.lock:
                m.last_used = time.time()
                with torch.inference_mode():
                    yield on_gpu
        finally:
            if on_gpu:
                # the work may run on a side stream (interactive()): let it finish before the model can be
                # parked by another thread (whose copy would run on a different stream)
                try:
                    torch.cuda.current_stream().synchronize()
                except Exception:  # noqa: BLE001
                    pass
            with self.lock:
                m.pins -= 1
                k = m.pinners.get(tid, 0) - 1
                if k > 0:
                    m.pinners[tid] = k
                else:
                    m.pinners.pop(tid, None)
                m.last_used = time.time()
                self.cond.notify_all()

    def unload_all(self) -> None:
        with self.lock:
            for m in self.models.values():
                if m.loaded and m.pins == 0 and m.state != "moving" and not m.loading:
                    self._drop(m)
            if cuda_ok():
                torch.cuda.empty_cache()

    # --- housekeeping -----------------------------------------------------------------------------
    def housekeeping(self) -> dict:
        """Gives VRAM back to the rest of the system while the backend is idle:
        - parks models that have been idle longer than their `idle_park_s` (generators, Grounding DINO);
        - releases PyTorch's cached-but-unused blocks (empty_cache) when more than 256 MB are cached.
        Only when no model is in use (pinned / moving). Returns what it did (for logs / tests)."""
        did: dict = {"parked": [], "released_gb": 0.0}
        if not cuda_ok():
            return did
        if not self.lock.acquire(timeout=0.5):
            return did
        try:
            if any(m.pins > 0 or m.state == "moving" or m.loading for m in self.models.values()):
                return did
            now = time.time()
            for m in self.models.values():
                if m.on_gpu and m.idle_park_s is not None and now - m.last_used > m.idle_park_s:
                    self._park(m)
                    did["parked"].append(m.name)
            reserved = torch.cuda.memory_reserved()
            slack = reserved - torch.cuda.memory_allocated()
            # Cache that empty_cache() could not return last time (segments that still hold a live tensor,
            # e.g. cached SAM embeddings) stays reserved: only retry once something new was reserved,
            # instead of a futile (device-synchronising) call every few seconds.
            if (slack > 256 * 1024 ** 2 and reserved > self._hk_floor + 64 * 1024 ** 2) or did["parked"]:
                torch.cuda.empty_cache()
                self._hk_floor = torch.cuda.memory_reserved()
                did["released_gb"] = round((slack - (self._hk_floor - torch.cuda.memory_allocated())) / GB, 2)
            elif reserved < self._hk_floor:
                self._hk_floor = reserved
        finally:
            self.lock.release()
        if did["parked"] or did["released_gb"] >= 0.25:
            log.info("idle: parked %s, released %.2f GB cache", did["parked"] or "nothing", did["released_gb"])
        return did

    def start_housekeeping(self, every_s: float = 4.0) -> None:
        def loop() -> None:
            while True:
                time.sleep(every_s)
                try:
                    self.housekeeping()
                except Exception:  # noqa: BLE001
                    log.exception("vram housekeeping failed")

        threading.Thread(target=loop, name="vram-housekeeping", daemon=True).start()


manager = VramManager()


def cap_process_memory(reserve_gb: float = 1.0) -> None:
    """Caps PyTorch's caching allocator at (total - reserve_gb) so it cannot grab the whole card: when the cap
    is reached it frees its cache and retries instead of pushing the desktop / browser into WDDM paging."""
    if not cuda_ok():
        return
    total = torch.cuda.mem_get_info()[1]
    frac = max(0.5, min(0.95, (total - reserve_gb * GB) / total))
    torch.cuda.set_per_process_memory_fraction(frac)
    manager.cap_bytes = int(frac * total)
    log.info("PyTorch VRAM cap: %.1f GB of %.1f GB", frac * total / GB, total / GB)
