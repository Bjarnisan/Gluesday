/**
 * Local AI asset generation: prompt + quick-pick ideas + style modifiers → pictures printed
 * as "prints" on the mat → use as cut-out (opens the cutting mat with the AI mask), as card
 * background, or keep in the project's assets. OWNER: AI frontend agent.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, Dialog, IconButton, Panel, PrintButton, ProgressStrip, Slider, Spinner, StickyNote, TextArea, TextInput, Toggle } from '../kit';
import { AI_OFFLINE_MESSAGE, errorMessage, generate, isAbort, modelAvailable, type AiError, type GeneratedImage } from '../../ai/client';
import { refreshAiStatus } from '../../ai/status';
import { randomSeed } from '../../util/random';
import { hasAsset } from '../../assets/assetStore';
import { useAiStatus } from './useAiStatus';
import { QUICK_PICKS, STYLE_MODS, buildPrompt, nameFor, sizeFor, type Aspect, type QuickPick } from './prompts';
import { ideasFor } from './ideas';
import { addGeneratedAsset, setCardBackground } from './assetActions';
import { cropGeneratedToSubject } from './genCrop';
import { ERROR_PAPER, openCuttingMat } from './actions';
import { MatBackdrop } from './mat/MatBackdrop';
import { LevelScope } from '../level/LevelScope';
import { MoreSettings } from '../level/MoreSettings';
import { Setting } from '../level/Setting';
import './ai.css';

type Quality = 'fast' | 'quality';

interface Result {
  key: string;
  img: GeneratedImage;
  url: string;
  cutoutUrl: string | null;
  seed: number;
  /** The whole picture in the project (card background / kept). */
  assetId?: string;
  maskAssetId?: string | null;
  /** The picture trimmed to its subject (cut-outs: the subject fills the cutting mat). */
  cutAssetId?: string;
  cutMaskAssetId?: string | null;
  usedAs?: string;
}

interface Batch {
  id: number;
  name: string;
  prompt: string;
  quality: Quality;
  ms: number;
  results: Result[];
}

/** Remembered between openings (session only). */
const memory = {
  subject: '',
  pickId: null as string | null,
  styleId: 'vintage',
  cutout: true,
  count: 2,
  seed: randomSeed() % 1_000_000,
  newSeedEachTime: true,
  quality: 'fast' as Quality,
  aspect: 'square' as Aspect,
  negative: '',
  batches: [] as Batch[],
  /** Qualities that made a picture this session: their model is loaded. */
  warm: new Set<Quality>(),
};
let batchCounter = 0;

const TIMING_KEY = 'ai-gen-ms-per-image';
function loadTiming(): Record<Quality, number> {
  try {
    const t = JSON.parse(localStorage.getItem(TIMING_KEY) ?? '{}');
    return { fast: t.fast ?? 2500, quality: t.quality ?? 9000 };
  } catch {
    return { fast: 2500, quality: 9000 };
  }
}
function saveTiming(q: Quality, msPerImage: number) {
  const t = loadTiming();
  // a sample far above the learned time is a model load or a hiccup, not the per-picture time
  if (msPerImage > t[q] * 4) return;
  t[q] = Math.round(t[q] * 0.5 + msPerImage * 0.5);
  try {
    localStorage.setItem(TIMING_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

async function cutoutPreview(img: Blob, mask: Blob): Promise<string> {
  const [a, m] = await Promise.all([createImageBitmap(img), createImageBitmap(mask)]);
  const c = new OffscreenCanvas(a.width, a.height);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(m, 0, 0, a.width, a.height);
  const md = g.getImageData(0, 0, a.width, a.height);
  g.clearRect(0, 0, a.width, a.height);
  g.drawImage(a, 0, 0);
  const id = g.getImageData(0, 0, a.width, a.height);
  let hasAlpha = false;
  for (let i = 3; i < md.data.length; i += 4)
    if (md.data[i] < 250) {
      hasAlpha = true;
      break;
    }
  for (let i = 0; i < id.data.length; i += 4) id.data[i + 3] = hasAlpha ? md.data[i + 3] : md.data[i];
  g.putImageData(id, 0, 0);
  a.close();
  m.close();
  return URL.createObjectURL(await c.convertToBlob({ type: 'image/png' }));
}

/** What the hidden options of the picture maker are set to, in one line ("Cut-out ready, square, fast, 2 pictures"). */
export function generateRecap(o: { cutout: boolean; aspect: Aspect; quality: Quality; count: number; negative: string; seed: number | null }): string {
  const parts = [o.cutout ? 'Cut-out ready' : 'Full picture', o.aspect, o.quality === 'fast' ? 'fast' : 'best quality', `${o.count} ${o.count === 1 ? 'picture' : 'pictures'}`];
  if (o.negative.trim()) parts.push(`avoiding ${o.negative.trim()}`);
  if (o.seed != null) parts.push(`always seed ${o.seed}`);
  return parts.join(', ');
}

export function GenerateDialog() {
  const close = useStore((s) => s.closeDialog);
  const args = useStore((s) => s.ui.dialogArgs) as { prompt?: string };
  const ai = useAiStatus();
  const genModel = ai.health?.models?.generate;
  const genOk = ai.state === 'online' && modelAvailable(ai.health, 'generate');

  const [subject, setSubject] = useState(args.prompt ?? memory.subject);
  const [pickId, setPickId] = useState<string | null>(args.prompt ? null : memory.pickId);
  const [styleId, setStyleId] = useState(memory.styleId);
  const [cutout, setCutout] = useState(memory.cutout);
  const [count, setCount] = useState(memory.count);
  const [seed, setSeed] = useState(memory.seed);
  const [newSeedEachTime, setNewSeedEachTime] = useState(memory.newSeedEachTime);
  const [quality, setQuality] = useState<Quality>(memory.quality);
  const [aspect, setAspect] = useState<Aspect>(memory.aspect);
  const [negative, setNegative] = useState(memory.negative);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [batches, setBatches] = useState<Batch[]>(memory.batches);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  const startRef = useRef(0);

  // remember settings
  useEffect(() => {
    Object.assign(memory, { subject, pickId, styleId, cutout, count, seed, newSeedEachTime, quality, aspect, negative, batches });
  }, [subject, pickId, styleId, cutout, count, seed, newSeedEachTime, quality, aspect, negative, batches]);

  useEffect(() => () => ctrlRef.current?.abort(), []);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setElapsed(performance.now() - startRef.current), 200);
    return () => clearInterval(t);
  }, [busy]);

  const pick = QUICK_PICKS.find((p) => p.id === pickId) ?? null;
  // the dozen ideas follow the card's style and the season (owner answer interface-ideas; local, no setting)
  const cardStyleId = useStore((s) => s.project.styleId);
  const ideas = useMemo(() => ideasFor(cardStyleId, new Date()), [cardStyleId]);
  const negIgnored = /negative[^.]{0,40}ignored/i.test(genModel?.note ?? '');
  const qualities = genModel?.qualities as Record<string, { available?: boolean; loaded?: boolean; name?: string }> | undefined;
  const built = useMemo(() => buildPrompt(subject || pick?.subject || '', styleId, cutout, negIgnored ? '' : negative), [subject, pick, styleId, cutout, negative, negIgnored]);
  const timing = loadTiming();
  // per-quality "loaded" if the helper reports it, else the generator as a whole; unknown counts as
  // not loaded, unless this quality already made a picture this session
  const qLoaded = qualities ? qualities[quality]?.loaded === true : genModel?.loaded === true;
  const firstLoad = !!(genOk && genModel && !qLoaded && !memory.warm.has(quality));
  const estimate = timing[quality] * count + (firstLoad ? (quality === 'fast' ? 12000 : 40000) : 0);

  const choosePick = (p: QuickPick) => {
    setPickId(p.id);
    setSubject(p.subject);
  };

  const run = async () => {
    const subj = subject.trim();
    if (!subj) {
      setError('Tell the AI what to make: type something or pick one of the ideas.');
      return;
    }
    if (!genOk) {
      const s = await refreshAiStatus();
      if (s.state !== 'online') {
        setError(AI_OFFLINE_MESSAGE);
        return;
      }
      if (!modelAvailable(s.health, 'generate')) {
        setError(`Picture generation isn't available: ${s.health?.models?.generate?.note ?? 'no generator model is installed.'}`);
        return;
      }
    }
    const useSeed = newSeedEachTime ? randomSeed() % 1_000_000 : seed;
    if (newSeedEachTime) setSeed(useSeed);
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setBusy(true);
    setError(null);
    setStatus(null);
    startRef.current = performance.now();
    setElapsed(0);
    const wasFirstLoad = firstLoad;
    try {
      const { width, height } = sizeFor(aspect, quality);
      const r = await generate(
        { prompt: built.prompt, subject: built.subject, style: built.style, extra: built.extra, negative: built.negative, seed: useSeed, quality, count, cutout, width, height },
        { signal: ctrl.signal },
      );
      if (!r.images.length) throw new Error('The AI helper returned no pictures.');
      // a run that had to load the model first says nothing about the per-picture time
      if (!wasFirstLoad) saveTiming(quality, r.ms / r.images.length);
      memory.warm.add(quality);
      void refreshAiStatus();
      const name = nameFor(subj, pick && pick.subject === subj ? pick : null);
      const results: Result[] = await Promise.all(
        r.images.map(async (img, i) => ({
          key: `${batchCounter}-${i}`,
          img,
          url: URL.createObjectURL(img.image),
          cutoutUrl: img.mask ? await cutoutPreview(img.image, img.mask).catch(() => null) : null,
          seed: img.seed,
        })),
      );
      const batch: Batch = { id: ++batchCounter, name, prompt: r.promptUsed || built.prompt, quality, ms: r.ms, results };
      setBatches((b) => [batch, ...b].slice(0, 4));
    } catch (e) {
      if (isAbort(e)) setStatus('Cancelled.');
      else {
        setError(errorMessage(e));
        if ((e as AiError).kind === 'offline') void refreshAiStatus();
      }
    } finally {
      if (ctrlRef.current === ctrl) ctrlRef.current = null;
      setBusy(false);
    }
  };

  const cancel = () => ctrlRef.current?.abort();

  const ensureAsset = async (b: Batch, r: Result): Promise<{ image: string; mask: string | null }> => {
    // still in this project? (results survive a New/Open project; the asset may be gone since)
    const proj = useStore.getState().project;
    if (r.assetId && proj.assets[r.assetId] && hasAsset(r.assetId)) return { image: r.assetId, mask: r.maskAssetId && proj.assets[r.maskAssetId] ? r.maskAssetId : null };
    const { image, mask } = await addGeneratedAsset(r.img, b.name, b.prompt);
    r.assetId = image.id;
    r.maskAssetId = mask?.id ?? null;
    setBatches((x) => [...x]);
    return { image: image.id, mask: mask?.id ?? null };
  };

  /** The picture trimmed to its subject for cutting out (falls back to the whole picture). */
  const ensureCutAsset = async (b: Batch, r: Result): Promise<{ image: string; mask: string | null }> => {
    const proj = useStore.getState().project;
    if (r.cutAssetId && proj.assets[r.cutAssetId] && hasAsset(r.cutAssetId)) return { image: r.cutAssetId, mask: r.cutMaskAssetId && proj.assets[r.cutMaskAssetId] ? r.cutMaskAssetId : null };
    const trimmed = await cropGeneratedToSubject(r.img);
    if (!trimmed.cropped) return ensureAsset(b, r);
    const { image, mask } = await addGeneratedAsset(trimmed, b.name, b.prompt);
    r.cutAssetId = image.id;
    r.cutMaskAssetId = mask?.id ?? null;
    setBatches((x) => [...x]);
    return { image: image.id, mask: mask?.id ?? null };
  };

  const useAsCutout = async (b: Batch, r: Result) => {
    const a = await ensureCutAsset(b, r);
    openCuttingMat({ assetId: a.image, maskAssetId: a.mask ?? undefined, returnTo: 'generate' });
  };
  const useAsBackground = async (b: Batch, r: Result) => {
    const a = await ensureAsset(b, r);
    const note = setCardBackground(a.image);
    r.usedAs = 'card background';
    setBatches((x) => [...x]);
    setStatus(`“${b.name}” is now the card background.${note ? ' ' + note : ''}`);
  };
  const keep = async (b: Batch, r: Result) => {
    await ensureAsset(b, r);
    r.usedAs = 'kept in Assets';
    setBatches((x) => [...x]);
  };

  const pct = Math.min(96, (elapsed / Math.max(1000, estimate)) * 100);

  return (
    <Dialog title="Make a picture with AI" icon="sparkle" onClose={close} width="95vw" className="gen-dialog">
      {/* Simple: the idea, a style, Make. The rest is behind ONE chip in Options; its recap says what the hidden ones are set to */}
      <LevelScope id="dialog:generate" title="Make a picture" level="simple" chip="manual" contains="ready to cut out, shape, things to avoid, quality, how many" recap={generateRecap({ cutout, aspect, quality, count, negative: negIgnored ? '' : negative, seed: newSeedEachTime ? null : seed })}>
      <div className="gen-root">
        <MatBackdrop seed={77} />
        <div className="gen-left">
          <div className="gen-left-scroll">
          <Panel title="What should it make?">
            <Setting level="simple">
            <TextArea
              value={subject}
              onChange={(v) => {
                setSubject(v);
                if (pick && v !== pick.subject) setPickId(null);
              }}
              rows={3}
              placeholder="e.g. a red bicycle with a basket"
            />
            </Setting>
            <Setting level="simple">
            <div className="cm-label">Ideas</div>
            <div className="gen-picks" role="group" aria-label="Ideas">
              {ideas.map((p) => (
                <Button key={p.id} size="sm" className="gen-pick" active={pickId === p.id} onClick={() => choosePick(p)} title={p.subject}>
                  <span className="gen-pick-emoji" aria-hidden>
                    {p.emoji}
                  </span>
                  {p.label}
                </Button>
              ))}
            </div>
            </Setting>
          </Panel>
          <Panel title="Style" tone="alt">
            <Setting level="simple">
            <div className="gen-styles">
              <ChoiceChips ariaLabel="Style" value={styleId} onChange={setStyleId} columns={3} options={STYLE_MODS.map((s) => ({ value: s.id, label: s.label, hint: s.phrase || 'Just the subject' }))} />
            </div>
            </Setting>
          </Panel>
          <Panel title="Options" tone="note">
            <Setting level="more">
            <Toggle label="Ready to cut out (plain background + mask)" checked={cutout} onChange={setCutout} hint="Asks for a single object on a plain background and returns a cut-out mask" />
            </Setting>
            <Setting level="more">
            <div className="cm-label">Shape</div>
            <ChoiceChips<Aspect>
              ariaLabel="Shape"
              value={aspect}
              onChange={setAspect}
              columns={3}
              options={[
                { value: 'square', label: 'Square' },
                { value: 'tall', label: 'Tall' },
                { value: 'wide', label: 'Wide' },
              ]}
            />
            </Setting>
            {!negIgnored && (
              <Setting level="more">
                <div className="cm-label">Things to avoid</div>
                <TextInput value={negative} onChange={setNegative} placeholder="e.g. people, snow" ariaLabel="Things to avoid" />
              </Setting>
            )}
            {/* a kept seed makes the same picture again: then both rows join the chip and count as changed */}
            <Setting level="all" changed={!newSeedEachTime}>
            <div className="cm-row gen-seed">
              <span className="cm-label">Seed</span>
              <TextInput value={String(seed)} onChange={(v) => setSeed(Math.max(0, parseInt(v.replace(/\D/g, '') || '0', 10)))} ariaLabel="Seed (number for the random pattern)" />
              <Button size="sm" icon="refresh" onClick={() => setSeed(randomSeed() % 1_000_000)} title="Roll a new seed">
                Roll
              </Button>
            </div>
            </Setting>
            <Setting level="all" changed={!newSeedEachTime}>
            <Toggle label="New seed every time" checked={newSeedEachTime} onChange={setNewSeedEachTime} hint="Off = the same seed gives the same picture again" />
            </Setting>
            <Setting level="all">
            <Button size="sm" variant="plain" onClick={() => setShowAdvanced((v) => !v)}>
              {showAdvanced ? '▾ Hide the full prompt' : '▸ Show the full prompt'}
            </Button>
            {showAdvanced && (
              <>
                <div className="cm-label">What the AI is told{cutout ? ' (+ “isolated on plain white”)' : ''}</div>
                <div className="cm-muted" style={{ userSelect: 'text' }}>
                  {built.prompt}
                </div>
              </>
            )}
            </Setting>
            <MoreSettings />
          </Panel>
          </div>
          <Panel className="gen-go" seed="gen-go" tape="none">
            <div className="gen-go-row">
              <Setting level="more">
              <div className="gen-quality">
                <div className="cm-label">Quality</div>
                <ChoiceChips<Quality>
                  ariaLabel="Quality"
                  value={quality}
                  onChange={setQuality}
                  columns={2}
                  options={[
                    { value: 'fast', label: 'Fast', hint: 'A second or two per picture' },
                    { value: 'quality', label: 'Best', hint: 'Slower, follows your words better' },
                  ]}
                />
              </div>
              </Setting>
              <Setting level="more">
              <Slider label="How many" fx="count" value={count} min={1} max={4} step={1} onChange={(v) => setCount(Math.round(v))} format={(v) => String(Math.round(v))} />
              </Setting>
            </div>
            <div className="gen-go-row">
              <Setting level="simple">
              <Button variant="primary" size="lg" icon="sparkle" onClick={() => void run()} disabled={busy || !genOk}>
                {busy ? 'Making…' : count > 1 ? `Make ${count} pictures` : 'Make it'}
              </Button>
              </Setting>
              {!busy && genOk && <span className="cm-muted">≈ {Math.max(1, Math.round(estimate / 1000))} s</span>}
            </div>
          </Panel>
        </div>

        <div className="gen-right">
          <div className="cm-row">
            <GenChip state={ai.state} genOk={genOk} loaded={genModel?.loaded} />
          </div>
          {/* the small model on this computer's NPU (switched on for one computer only): what it is, said once */}
          {genOk && typeof genModel?.small === 'string' && <div className="cm-muted gen-small">{genModel.small}</div>}
          {!genOk && ai.state !== 'checking' && ai.state !== 'unknown' && (
            <StickyNote className="gen-progress" seed="gen-off">
              {ai.state === 'online' ? `Picture generation isn't available: ${genModel?.note ?? 'no generator model is installed in the AI helper.'}` : AI_OFFLINE_MESSAGE}
              <div className="cm-row" data-level-chrome="note">
                <Button size="sm" icon="refresh" onClick={() => void refreshAiStatus()}>
                  Check again
                </Button>
              </div>
            </StickyNote>
          )}
          {busy && (
            <StickyNote className="gen-progress" seed="gen-busy">
              <Spinner label={`Making ${count > 1 ? `${count} pictures` : 'your picture'}… ${(elapsed / 1000).toFixed(1)} s`} />
              {firstLoad && <div className="cm-muted">First time: the AI helper is loading the picture model (can take a minute).</div>}
              <ProgressStrip value={pct / 100} label="Making the picture" />
              <div className="cm-row" data-level-chrome="note">
                <Button size="sm" variant="plain" onClick={cancel}>
                  Cancel
                </Button>
              </div>
            </StickyNote>
          )}
          {error && (
            <div className="cm-note is-error cm-note-inline" role="alert" data-level-chrome="note">
              <StickyNote seed="gen-error" color={ERROR_PAPER}>
              <span>{error}</span>
              <IconButton icon="close" size="sm" variant="plain" label="Dismiss" onClick={() => setError(null)} />
              </StickyNote>
            </div>
          )}
          {status && !error && <div className="cm-chip">{status}</div>}
          {!batches.length && !busy && (
            <div className="gen-empty">
              <h3>Fresh prints appear here</h3>
              Pick an idea and a style, then press the Make button. Every picture can be printed on paper, cut out with scissors and glued onto the card, or used as the card background.
            </div>
          )}
          {batches.map((b) => (
            <div key={b.id}>
              <div className="cm-row" style={{ color: '#e8fcec', textShadow: '0 1px 2px rgba(0,0,0,.6)' }}>
                <strong>{b.name}</strong>
                <span className="cm-muted" style={{ color: 'inherit' }}>
                  {b.quality === 'fast' ? 'fast' : 'quality'} · {(b.ms / 1000).toFixed(1)} s
                </span>
              </div>
              <div className="gen-results">
                {b.results.map((r) => (
                  <ResultCard key={r.key} r={r} onCut={() => void useAsCutout(b, r)} onBackground={() => void useAsBackground(b, r)} onKeep={() => void keep(b, r)} onSeed={() => {
                    setSeed(r.seed);
                    setNewSeedEachTime(false);
                  }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      </LevelScope>
    </Dialog>
  );
}

function ResultCard(props: { r: Result; onCut: () => void; onBackground: () => void; onKeep: () => void; onSeed: () => void }) {
  const { r } = props;
  const [showCut, setShowCut] = useState(!!r.cutoutUrl);
  return (
    <div className="gen-card" data-level-chrome="row">
      {r.cutoutUrl ? (
        <PrintButton bare className="gen-card-img" onClick={() => setShowCut((v) => !v)} title="Click to toggle the cut-out preview">
          <img src={showCut ? r.cutoutUrl : r.url} alt="" />
          <span className="gen-badge">{showCut ? '✂ cut-out mask' : 'original'}</span>
        </PrintButton>
      ) : (
        <div className="gen-card-img">
          <img src={r.url} alt="" />
        </div>
      )}
      <div className="gen-card-meta">
        <Setting level="all">
          <Button size="sm" variant="plain" onClick={props.onSeed} title="Use this seed again">
            seed {r.seed}
          </Button>
        </Setting>
        {r.usedAs ? (
          <span>✓ {r.usedAs}</span>
        ) : r.assetId ? (
          <span>✓ kept</span>
        ) : (
          <Button size="sm" variant="plain" onClick={props.onKeep} title="Keep this picture in the project's pictures, to use later">
            + keep for later
          </Button>
        )}
      </div>
      <div className="gen-card-actions">
        <Button size="sm" variant="primary" icon="scissors" onClick={props.onCut}>
          Cut out
        </Button>
        <Button size="sm" icon="image" onClick={props.onBackground}>
          Card background
        </Button>
      </div>
    </div>
  );
}

function GenChip(props: { state: string; genOk: boolean; loaded?: boolean }) {
  let cls = 'is-off', text = 'AI helper offline';
  if (props.state === 'unknown' || props.state === 'checking') {
    cls = 'is-wait';
    text = 'Looking for the AI helper…';
  } else if (props.state === 'online' && !props.genOk) {
    cls = 'is-warn';
    text = 'No picture model installed';
  } else if (props.state === 'online') {
    cls = 'is-on';
    text = `Ready${props.loaded === false ? ' (loads on first use)' : ''}`;
  }
  return (
    <span className={`cm-chip cm-ai ${cls}`} title="The picture maker on this computer">
      <span className="cm-dot" />
      {text}
    </span>
  );
}
