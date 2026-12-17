"""CPU-shadowed modules: moving to the CPU is free (parameters are re-pointed at a CPU copy kept in RAM),
moving to the GPU is one host->device copy. Used for the big generator components that come and go.
"""
from __future__ import annotations

import itertools

import torch


class Shadow:
    def __init__(self, module: torch.nn.Module, pin: bool = False, skip: tuple[str, ...] = ()) -> None:
        """skip: parameter-name prefixes left out (e.g. the decoder layers, when those are streamed
        layer by layer with Shadows of their own)."""
        self.module = module
        self.skip = skip
        self.cpu: dict[str, torch.Tensor] = {}
        self.device = torch.device("cpu")
        for name, t in self._tensors():
            ct = t.detach().to("cpu")
            if pin and torch.cuda.is_available():
                ct = ct.pin_memory()
            self.cpu[name] = ct
            t.data = ct
        self.bytes = sum(t.numel() * t.element_size() for t in self.cpu.values())

    def _tensors(self):
        # named_parameters() de-duplicates tied weights, so a shared Parameter is moved once
        it = itertools.chain(self.module.named_parameters(), self.module.named_buffers())
        if self.skip:
            return ((n, t) for n, t in it if not n.startswith(self.skip))
        return it

    def to(self, dev: torch.device | str) -> None:
        dev = torch.device(dev)
        if dev.type == self.device.type:
            return
        if dev.type == "cpu":
            for name, t in self._tensors():
                t.data = self.cpu[name]
        else:
            try:
                for name, t in self._tensors():
                    t.data = self.cpu[name].to(dev, non_blocking=True)
                torch.cuda.synchronize()
            except Exception:
                # e.g. OOM half-way: put everything back so the module is consistently on the CPU
                for name, t in self._tensors():
                    t.data = self.cpu[name]
                torch.cuda.empty_cache()
                raise
        self.device = dev

    @property
    def gb(self) -> float:
        return self.bytes / 1024 ** 3
