/** Craft box: the tool's flyout (four pictures, size, colour) and the same settings for a picked thing. */
import { BODY_MARK, CORD_MARK, KNOT_MARK, PIPE_MARK, REST_MARK, TINSEL_MARK, WOOL_MARK } from '../model/newMarks';
import { Button, ChoiceChips, ColorSwatch, Icon, Panel, Slider, TextInput, CHRISTMAS_SWATCHES } from '../ui/kit';
import { LevelScope } from '../ui/level/LevelScope';
import { Setting } from '../ui/level/Setting';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { editLayers } from '../ui/panels/layerOps';
import { mm } from '../ui/panels/format';
import type { CraftKind, CraftLayer, StitchKind } from '../model/types';
import { HANDLE_MM, LEAN_MAX } from './handle';
import { CRAFT_DEFAULTS, CRAFT_OFFERED, newHandle, newSizeMm, sizeKey, isPipe, sizeRange, STITCH_KINDS } from './model';
import { SEAM_THREAD } from './stitches';
import { PIECES } from './goldBreak';
import { gapMm, NEEDLE_DEFAULT, NEEDLES } from './pins';
import { inPieces } from './place';
import { useStore } from '../state/store';
import { MECH_NAMES } from '../mech/tag';
import { MECH_HINTS, MECH_READY, addMoving } from '../mech/menu';
import './craftbox.css';

export const CRAFT_HINTS: Record<CraftKind, string> = {
  cotton: 'Dab on the card for a tuft, or drag to draw a drift of cotton wool.',
  button: 'Click where the button goes.',
  eyes: 'Click where the pair of eyes goes.',
  yarn: 'Drag to lay yarn along your line.',
  pin: 'Click where the split pin goes through the paper.',
  thread: 'Drag to sew a line. Click a piece to sew it on. Or write a word below and click where it goes.',
  pins: 'Drag to prick a line, click for one hole, or click a piece to prick round it. The picture shines when the candle is lit.',
  gold: 'Click where the card broke, or drag along its longest crack: it is put together again with gold. Your skill says how neat the gold is.',
  post: '',
  pompom: 'Click where the pom-pom goes.',
};

const SIZE_LABEL: Record<CraftKind, string> = { cotton: 'Width of the tuft', button: 'Button size', eyes: 'Size of each eye', yarn: 'Thickness', pin: 'Size of the head', thread: 'Thread thickness', pins: 'Size of the needle', gold: 'Width of the gold', post: '', pompom: 'Size of the ball' };

const SWATCHES: Record<CraftKind, string[]> = {
  cotton: ['#f6f5f2', '#f4c9d2', '#c5dcf0', '#f4e3a1', '#c9e3bd'],
  button: ['#c23b33', '#ece8de', '#e6dcc2', '#2f5f9e', '#2f6b45', '#e0a526', '#222226', '#8a5a36'],
  eyes: [],
  yarn: ['#b3262c', '#2f6b45', '#d0a63a', '#ece8de', '#2f5f9e', '#8a5a36', '#222226'],
  pin: ['#c99a3c', '#b9bcc0', '#b3262c', '#2f6b45', '#2f5f9e', '#ece8de'],
  thread: ['#b3262c', '#2f6b45', '#d0a63a', '#ece8de', '#2f5f9e', '#8a5a36', '#222226'],
  pins: [],
  gold: ['#d6a948', '#c3c6cb', '#c98a63'],
  post: [],
  pompom: ['#c4161c', '#1f7a3f', '#d6a62e', '#f1efe9', '#2459a8', '#d8568c', '#222226'],
};

/** Tinsel comes in the colours of metal film. */
const TINSEL = ['#c3c6cb', '#d6a948', '#c4202c', '#1f8a45', '#2466c4'];

function Colour(props: { craft: CraftKind; tinsel?: boolean; value: string; onChange: (c: string) => void }) {
  if (!SWATCHES[props.craft].length) return null;
  return (
    <Setting level="simple">
      <div className="pp-sub">Colour</div>
      <ColorSwatch color={props.value} swatches={[...new Set([...(props.tinsel ? TINSEL : SWATCHES[props.craft]), ...CHRISTMAS_SWATCHES])]} onChange={props.onChange} label="Colour" />
    </Setting>
  );
}

function Stitch(props: { value: StitchKind; onChange: (v: StitchKind) => void }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Stitch</div>
      <ChoiceChips<StitchKind> ariaLabel="Stitch" value={props.value} columns={3} options={[...STITCH_KINDS]} onChange={props.onChange} />
    </Setting>
  );
}

function Word(props: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Word to sew</div>
      <TextInput ariaLabel="Word to sew" value={props.value} maxLength={40} placeholder={props.placeholder} onChange={props.onChange} />
    </Setting>
  );
}

/** The needle first, then how close the holes are: the two things that make the picture. */
function PinSettings() {
  const sizes = useToolPrefs((s) => s.craftSizes);
  const close = useToolPrefs((s) => s.pinClose);
  const through = useToolPrefs((s) => s.pinThrough);
  const word = useToolPrefs((s) => s.pinWord);
  const set = useToolPrefs((s) => s.set);
  const size = sizes.pins ?? NEEDLE_DEFAULT;
  return (
    <>
      <Setting level="simple">
        <div className="pp-sub">Size of the needle</div>
        <ChoiceChips<string> ariaLabel="Size of the needle" value={String(size)} columns={3} options={NEEDLES.map((n) => ({ ...n, value: String(n.value) }))} onChange={(v) => set({ craftSizes: { ...sizes, pins: Number(v) } })} />
      </Setting>
      <Setting level="simple">
        <Slider label="How close together" fx="size" value={close} min={0} max={1} step={0.05} ends={['Apart', 'Close']} format={(v) => `${gapMm(v, size).toFixed(1)} mm apart`} onChange={(v) => set({ pinClose: v })} />
      </Setting>
      <Setting level="simple">
        <div className="pp-sub">Round a clicked piece</div>
        <ChoiceChips<'around' | 'through'>
          ariaLabel="Round a clicked piece"
          value={through ? 'through' : 'around'}
          columns={2}
          options={[
            { value: 'around', label: 'Outside it', hint: 'A ring of holes a little outside the edge.' },
            { value: 'through', label: 'Through it', hint: 'Just inside the edge, through the piece and the card.' },
          ]}
          onChange={(v) => set({ pinThrough: v === 'through' })}
        />
      </Setting>
      <Setting level="simple">
        <div className="pp-sub">Word to prick</div>
        <TextInput ariaLabel="Word to prick" value={word} maxLength={40} placeholder="empty: drag to prick" onChange={(v) => set({ pinWord: v })} />
      </Setting>
    </>
  );
}

function Pieces(props: { value: number; onChange: (v: number) => void }) {
  return (
    <Setting level="all">
      <Slider label="Pieces" fx="size" value={props.value} min={PIECES.min} max={PIECES.max} step={1} format={String} onChange={props.onChange} />
    </Setting>
  );
}

type Yarn = NonNullable<CraftLayer['yarn']>;

function YarnKind(props: { value: Yarn; onChange: (v: Yarn) => void }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Kind of yarn</div>
      <ChoiceChips<Yarn>
        ariaLabel="Kind of yarn"
        value={props.value}
        columns={2}
        options={[
          { value: 'wool', label: 'Knitting wool', hint: 'Soft, fuzzy and plump.' },
          { value: 'cord', label: 'Cord', hint: 'A hard twisted string.' },
          { value: 'pipe', label: 'Pipe cleaner', hint: 'A furry wire that bends.' },
          { value: 'tinsel', label: 'Tinsel', hint: 'A shiny pipe cleaner: thin metal strips on a twisted wire.' },
        ]}
        onChange={props.onChange}
      />
    </Setting>
  );
}

/** Flat on the card, or standing up from it. */
function Stands(props: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Setting level="more" changed={props.value} keepWhen={props.value}>
      <div className="pp-sub">On the card</div>
      <ChoiceChips<'flat' | 'handle'>
        ariaLabel="On the card"
        value={props.value ? 'handle' : 'flat'}
        columns={2}
        options={[
          { value: 'flat', label: 'Lies flat', hint: 'Glued down along your line.' },
          { value: 'handle', label: 'Handle', hint: 'Stands up in an arch, its two ends through holes in the card.' },
        ]}
        onChange={(v) => props.onChange(v === 'handle')}
      />
    </Setting>
  );
}

/** How a handle is bent. */
function HandleSettings({ layer, edit }: { layer: CraftLayer; edit: (recipe: (l: CraftLayer) => void, label: string) => void }) {
  const h = layer.handle!;
  return (
    <>
      <Setting level="more">
        <Slider label="Height of the handle" fx="size" value={h.heightMm} min={HANDLE_MM.min} max={HANDLE_MM.max} step={1} format={mm} onChange={(v) => edit((l) => void (l.handle!.heightMm = v), 'Height of the handle')} />
      </Setting>
      <Setting level="more">
        <Slider label="How far it leans over" fx="size" value={Math.abs(h.lean)} min={0} max={LEAN_MAX} step={1} ends={['Upright', 'Far over']} format={(v) => `${Math.round(v)}°`} onChange={(v) => edit((l) => void (l.handle!.lean = Object.is(Math.sign(l.handle!.lean), -1) || Object.is(l.handle!.lean, -0) ? -v : v), 'How far it leans over')} />
      </Setting>
      <Setting level="more">
        <Button title="It leans over to the other side of its two holes" onClick={() => edit((l) => void (l.handle!.lean = -l.handle!.lean), 'Lean the other way')}>Lean the other way</Button>
      </Setting>
      <Setting level="more">
        <div className="pp-sub">Its ends</div>
        <ChoiceChips<'twisted' | 'flat'>
          ariaLabel="Its ends"
          value={h.ends}
          columns={2}
          options={[
            { value: 'twisted', label: 'Twisted on', hint: 'Brought round from behind and twisted round the handle itself.' },
            { value: 'flat', label: 'Bent flat', hint: 'Bent flat behind the card, where nobody sees them.' },
          ]}
          onChange={(v) => edit((l) => void (l.handle!.ends = v), 'Its ends')}
        />
      </Setting>
    </>
  );
}

type Pom = NonNullable<CraftLayer['pom']>;

function PomKind(props: { value: Pom; onChange: (v: Pom) => void }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Kind of pom-pom</div>
      <ChoiceChips<Pom>
        ariaLabel="Kind of pom-pom"
        value={props.value}
        columns={2}
        options={[
          { value: 'tinsel', label: 'With tinsel', hint: 'Soft, with thin shiny strips sticking out all round.' },
          { value: 'fluffy', label: 'Fluffy', hint: 'Soft all over.' },
        ]}
        onChange={props.onChange}
      />
    </Setting>
  );
}

export function CraftFlyout() {
  const craft = useToolPrefs((s) => s.craftKind);
  const sizes = useToolPrefs((s) => s.craftSizes);
  const colors = useToolPrefs((s) => s.craftColors);
  const yarn = useToolPrefs((s) => s.craftYarn);
  const pom = useToolPrefs((s) => s.craftPom);
  const handle = useToolPrefs((s) => s.craftHandle);
  const stitch = useToolPrefs((s) => s.craftStitch);
  const word = useToolPrefs((s) => s.craftWord);
  const pieces = useToolPrefs((s) => s.goldPieces);
  const set = useToolPrefs((s) => s.set);
  const d = CRAFT_DEFAULTS[craft];
  return (
    <LevelScope id="flyout:craft" title="Craft box" level="simple" chip="none">
      <Setting level="simple">
        <div className="cb-things">
          {CRAFT_OFFERED.map((k) => (
            <Button key={k} className="cb-thing" active={craft === k} title={CRAFT_HINTS[k]} onClick={() => set({ craftKind: k })}>
              <Icon name={k} size={34} />
              <span>{CRAFT_DEFAULTS[k].name}</span>
            </Button>
          ))}
        </div>
        <div className="pp-sub">Parts that move</div>
        <div className="cb-things cb-moves">
          {MECH_READY.map((k) => (
            <Button key={k} className="cb-thing" title={MECH_HINTS[k]} onClick={() => void addMoving(k)}>
              <Icon name={k} size={34} />
              <span>{MECH_NAMES[k]}</span>
            </Button>
          ))}
        </div>
      </Setting>
      {craft === 'pins' ? (
        <PinSettings />
      ) : craft === 'thread' ? (
        <>
          <Stitch value={stitch} onChange={(v) => set({ craftStitch: v })} />
          <Word value={word} placeholder="empty: drag to sew" onChange={(v) => set({ craftWord: v })} />
        </>
      ) : (
        <Setting level="simple">
          <Slider label={SIZE_LABEL[craft]} fx={craft === 'yarn' ? 'width' : 'size'} value={sizes[sizeKey(craft, yarn)] ?? newSizeMm(craft, yarn)} min={sizeRange(craft, yarn)[0]} max={sizeRange(craft, yarn)[1]} step={craft === 'yarn' ? 0.1 : 0.5} format={mm} onChange={(v) => set({ craftSizes: { ...sizes, [sizeKey(craft, yarn)]: v } })} />
        </Setting>
      )}
      {craft === 'gold' && <Pieces value={pieces} onChange={(v) => set({ goldPieces: v })} />}
      <Colour craft={craft} tinsel={craft === 'yarn' && yarn === 'tinsel'} value={colors[craft] ?? d.color} onChange={(c) => set({ craftColors: { ...colors, [craft]: c } })} />
      {craft === 'yarn' && <YarnKind value={yarn} onChange={(v) => set({ craftYarn: v })} />}
      {craft === 'yarn' && isPipe(yarn) && <Stands value={handle} onChange={(v) => set({ craftHandle: v })} />}
      {craft === 'pompom' && <PomKind value={pom} onChange={(v) => set({ craftPom: v })} />}
      <p className="tb-hint">{craft === 'yarn' && isPipe(yarn) && handle ? 'Drag from where one end goes through the card to where the other does.' : CRAFT_HINTS[craft]}</p>
    </LevelScope>
  );
}

/** The settings of one picked craft box thing (right-hand panel). */
export function CraftProps(props: { layer: CraftLayer }) {
  const { layer } = props;
  const d = CRAFT_DEFAULTS[layer.craft];
  const edit = (recipe: (l: CraftLayer) => void, label: string) => editLayers([layer.id], (l) => recipe(l as CraftLayer), label, `craft-${label}`);
  return (
    <Panel tone="note" seed="pp-craft" title={isPipe(layer.yarn) ? 'Pipe cleaner' : d.name}>
      {layer.craft === 'pins' ? (
        <p className="tb-hint">{(layer.holes?.length ?? 0) / 3} holes. A hole in paper stays where it was made; light the candle to see the picture.</p>
      ) : layer.craft === 'thread' ? (
        <>
          <Stitch value={layer.stitch ?? 'back'} onChange={(v) => edit((l) => void (l.stitch = v), 'Stitch')} />
          {layer.word !== undefined && <Word value={layer.word} placeholder="a word" onChange={(v) => v.trim() && edit((l) => {
            // (a name the user gave stays)
            if (l.name === `Sewn "${l.word}"`) l.name = `Sewn "${v}"`;
            l.word = v;
          }, 'Word')} />}
        </>
      ) : (
        <Setting level="simple">
          <Slider label={SIZE_LABEL[layer.craft]} fx={layer.craft === 'yarn' ? 'width' : 'size'} value={layer.sizeMm} min={sizeRange(layer.craft, layer.yarn)[0]} max={sizeRange(layer.craft, layer.yarn)[1]} step={layer.craft === 'yarn' ? 0.1 : 0.5} format={mm} onChange={(v) => edit((l) => void (l.sizeMm = v), 'Size')} />
        </Setting>
      )}
      {layer.craft === 'button' && (
        <Setting level="simple">
          <div className="pp-sub">Held on by</div>
          <ChoiceChips<'glue' | 'thread'>
            ariaLabel="Held on by"
            value={layer.sewn ? 'thread' : 'glue'}
            columns={2}
            options={[
              { value: 'glue', label: 'Glue', hint: 'Stuck down.' },
              { value: 'thread', label: 'Sewn on', hint: 'Thread through its holes and through the card.' },
            ]}
            onChange={(v) => edit((l) => void (v === 'thread' ? (l.sewn = SEAM_THREAD) : delete l.sewn), 'Held on by')}
          />
          {layer.sewn && <div className="pp-sub">Thread colour</div>}
          {layer.sewn && <ColorSwatch color={layer.sewn} swatches={SWATCHES.thread} onChange={(c) => edit((l) => void (l.sewn = c), 'Thread colour')} label="Thread colour" />}
        </Setting>
      )}
      {layer.mend && <Pieces value={layer.mend.pieces} onChange={(v) => {
        const c = useStore.getState().project.canvas;
        edit((l) => inPieces(l, v, { w: c.widthPx, h: c.heightPx, pxPerMm: c.dpi / 25.4 }), 'Pieces');
      }} />}
      <Colour craft={layer.craft} tinsel={layer.yarn === 'tinsel'} value={layer.color} onChange={(c) => edit((l) => void (l.color = c), 'Colour')} />
      {layer.craft === 'yarn' && <YarnKind value={layer.yarn ?? 'wool'} onChange={(v) => edit((l) => {
        // (a pipe cleaner is twice as thick as yarn: going to or from it takes that kind's usual thickness, and its name)
        if (isPipe(v) !== isPipe(l.yarn)) l.sizeMm = newSizeMm('yarn', v);
        if (l.name === 'Yarn' && isPipe(v)) l.name = 'Pipe cleaner';
        else if (l.name === 'Pipe cleaner' && !isPipe(v)) l.name = 'Yarn';
        // (and the way that kind lies down)
        if (isPipe(v)) for (const k of Object.keys(REST_MARK) as (keyof typeof REST_MARK)[]) delete l[k];
        else if (isPipe(l.yarn)) Object.assign(l, REST_MARK);
        if (isPipe(v)) delete l.knotV;
        else if (isPipe(l.yarn)) Object.assign(l, KNOT_MARK);
        // (wool has a round look of its own; one that is wool already keeps the one it has)
        if (l.roundV && v !== (l.yarn ?? 'wool')) l.roundV = v === 'wool' ? WOOL_MARK.roundV : REST_MARK.roundV;
        l.yarn = v;
        if (v === 'cord') Object.assign(l, CORD_MARK); // (a cord chosen now is one of today)
        if (v === 'tinsel') Object.assign(l, BODY_MARK);
        else delete l.bodyV;
        if (isPipe(v)) Object.assign(l, v === 'tinsel' ? TINSEL_MARK : PIPE_MARK);
        else delete l.handle; // (wool and cord do not stand)
      }, 'Yarn')} />}
      {layer.craft === 'yarn' && isPipe(layer.yarn) && <Stands value={!!layer.handle} onChange={(v) => edit((l) => {
        if (!v) delete l.handle;
        else if (!l.handle) l.handle = newHandle(useStore.getState().project, layer);
      }, v ? 'Stand it up' : 'Lay it flat')} />}
      {layer.handle && <HandleSettings layer={layer} edit={edit} />}
      {layer.craft === 'pompom' && <PomKind value={layer.pom ?? 'tinsel'} onChange={(v) => edit((l) => void (l.pom = v), 'Kind of pom-pom')} />}
    </Panel>
  );
}
