/**
 * Style tab: project style (switchable any time; layer overrides are kept), background card,
 * lighting and finish. OWNER: panels/viewport agent.
 */
import type { Draft } from 'immer';
import type { Background, CutToolId, Finish, Lighting, PaperTypeId, Project, SurfaceKind } from '../../model/types';
import { useStore } from '../../state/store';
import { STYLES, getStyle } from '../../model/styles';
import { DEFAULT_FINISH, DEFAULT_LIGHTING, styleBackground } from '../../model/factory';
import { PAPER_TYPES, getPaperType } from '../../model/papers';
import { CUT_TOOLS } from '../../model/cutTools';
import { applyProjectStyle } from '../../project/styleSwitch';
import { setCardBackground } from '../ai/assetActions';
import { UI_THEMES } from '../theme/themes';
import { Button, ChoiceChips, ColorSwatch, Select, Slider, Toggle, CHRISTMAS_SWATCHES } from '../kit';
import { Section } from './controls';
import { LightDial } from './LightDial';

const st = () => useStore.getState();

function edit(recipe: (d: Draft<Project>) => void, label: string, coalesce?: string) {
  st().updateProject(recipe, { label, coalesce });
}

/** (shared implementation: project/styleSwitch.ts) */
export { applyProjectStyle };

const SURFACES: { value: SurfaceKind; label: string }[] = [
  { value: 'none', label: 'Nothing (just the card)' },
  { value: 'wood', label: 'Wooden table' },
  { value: 'cutting-mat', label: 'Green cutting mat' },
  { value: 'linen', label: 'Linen cloth' },
  { value: 'kraft-desk', label: 'Kraft paper desk' },
  { value: 'felt', label: 'Felt' },
];

function StyleCards(props: { project: Project }) {
  const { project } = props;
  const theme = useStore((s) => s.ui.theme);
  const style = getStyle(project.styleId);
  const overridden = project.layers.filter((l) => Object.keys(l.look).some((k) => Object.keys((l.look as Record<string, object>)[k] ?? {}).length)).length;
  const themeDef = style.uiTheme ? UI_THEMES.find((t) => t.id === style.uiTheme) : undefined;
  return (
    <Section title="Project style" id="style-cards" className="sp-styles">
      <p className="pp-desc">Switch any time — every piece follows the style unless you changed it by hand.</p>
      <div className="sp-cards">
        {STYLES.map((s, i) => (
          <Button key={s.id} className={`sp-card sp-card-${s.id}`} active={s.id === project.styleId} onClick={() => applyProjectStyle(s.id)} title={s.description}>
            <span className="sp-card-swatches" style={{ ['--tilt' as string]: `${((i * 37) % 7) - 3}deg` }}>
              <span className="sp-card-bg" style={{ background: s.background.color ?? '#f4efe2' }} />
              {s.palette.slice(0, 5).map((c, k) => (
                <span key={k} className="sp-card-chip" style={{ background: c, ['--k' as string]: k }} />
              ))}
            </span>
            <span className="sp-card-text">
              <span className="sp-card-name">{s.name}</span>
              <span className="sp-card-desc">{s.description}</span>
            </span>
          </Button>
        ))}
      </div>
      <div className="pp-actions">
        <Button
          size="sm"
          icon="refresh"
          disabled={!overridden}
          onClick={() =>
            edit((d) => {
              for (const l of d.layers) l.look = {};
            }, 'Reset all pieces to style')
          }
          title="Forget every per-piece cut / paper / glue change"
        >
          Reset all pieces to style{overridden ? ` (${overridden})` : ''}
        </Button>
        {themeDef && theme !== themeDef.id && (
          <Button size="sm" variant="plain" icon="palette" onClick={() => st().setUi({ theme: themeDef.id })} title="Switch the app's look to the theme that suits this style">
            UI: {themeDef.name}
          </Button>
        )}
      </div>
    </Section>
  );
}

function BackgroundSection(props: { project: Project }) {
  const { project } = props;
  const bg = project.background;
  const style = getStyle(project.styleId);
  const set = (recipe: (b: Draft<Background>) => void, label: string, key?: string) => edit((d) => recipe(d.background), label, key ? `bg-${key}` : undefined);
  const images = Object.values(project.assets).filter((a) => a.kind === 'source' || a.kind === 'generated');
  const swatches = [...new Set([...style.palette, '#1d3557', '#7fb3d5', '#2f6d3f', '#e3ddcf', '#b58a5a', '#ecd9b0', '#111111', ...CHRISTMAS_SWATCHES])];
  return (
    <Section
      title="The card"
      id="style-bg"
      collapsible
      onReset={() =>
        // (a printed picture stays on printable card; the old card's picture-swap memory is dropped)
        edit((d) => void (d.background = styleBackground(st().project.background, d.styleId) as Draft<Background>), 'Card to style')
      }
      canReset
    >
      <div className="pp-frow pp-tint">
        <span className="pp-sub">Card colour</span>
        <ColorSwatch
          // (with a picture the renderer prints on the paper's own tint / colour, not background.color)
          color={bg.imageAssetId ? (bg.paper.tint ?? getPaperType(bg.paper.type).baseColor) : bg.color}
          swatches={swatches}
          label="Card colour"
          onChange={(c) =>
            set(
              (b) => {
                b.color = c;
                b.paper.tint = c;
              },
              'Card colour',
              'color',
            )
          }
        />
      </div>
      <Select<PaperTypeId>
        label="Card paper"
        value={bg.paper.type}
        options={PAPER_TYPES.map((p) => ({ value: p.id, label: p.name, hint: p.description }))}
        onChange={(v) =>
          set(
            (b) => {
              b.paper.type = v;
              if (getPaperType(v).dyedThrough && !b.paper.tint) b.color = getPaperType(v).baseColor;
            },
            'Card paper',
          )
        }
      />
      <Select
        label="Picture printed on the card"
        value={bg.imageAssetId ?? ''}
        options={[{ value: '', label: images.length ? 'None' : 'None (import or generate a picture first)' }, ...images.map((a) => ({ value: a.id, label: a.name }))]}
        onChange={(v) => void setCardBackground(v || null)}
        hint="A picture printed full-bleed on the card itself (dark or coloured card is swapped for white card so the print shows)"
      />
      <Select<CutToolId | 'clean'>
        label="Card edge"
        value={bg.edge}
        options={[{ value: 'clean', label: 'Clean (straight trimmed)' }, ...CUT_TOOLS.map((t) => ({ value: t.id, label: t.name, hint: t.description }))]}
        onChange={(v) => set((b) => void (b.edge = v), 'Card edge')}
      />
      <Select<SurfaceKind> label="Lying on" value={bg.surface} options={SURFACES} onChange={(v) => set((b) => void (b.surface = v), 'Table surface')} hint="Shown around the card when Finish → Show table is on" />
      <Slider label="Wrinkles" value={bg.paper.wrinkle} min={0} max={1} step={0.01} onChange={(v) => set((b) => void (b.paper.wrinkle = v), 'Card wrinkles', 'wrinkle')} />
      <Slider label="Age" value={bg.paper.aging} min={0} max={1} step={0.01} onChange={(v) => set((b) => void (b.paper.aging = v), 'Card age', 'aging')} />
    </Section>
  );
}

function LightingSection(props: { project: Project }) {
  const L = props.project.lighting;
  const style = getStyle(props.project.styleId);
  const set = (patch: Partial<Lighting>, key: string) => edit((d) => void Object.assign(d.lighting, patch), 'Lighting', `light-${key}`);
  return (
    <Section title="Lighting" id="style-light" collapsible onReset={() => edit((d) => void (d.lighting = { ...DEFAULT_LIGHTING, ...style.lighting }), 'Lighting to style')} canReset>
      <div className="sp-light">
        <LightDial azimuthDeg={L.azimuthDeg} elevationDeg={L.elevationDeg} onChange={(v) => set({ azimuthDeg: v }, 'az')} />
        <div className="sp-light-side">
          <div className="pp-sub">Light from</div>
          <div className="sp-light-dir">{describeAzimuth(L.azimuthDeg)}</div>
          <p className="pp-desc">Drag the sun around the dial. Shadows fall the other way.</p>
        </div>
      </div>
      <Slider label="Lamp height" value={L.elevationDeg} min={5} max={90} step={1} ends={['Low, long shadows', 'Overhead']} format={(v) => `${Math.round(v)}°`} onChange={(v) => set({ elevationDeg: v }, 'el')} />
      <Slider label="Brightness" value={L.intensity} min={0.2} max={2} step={0.01} onChange={(v) => set({ intensity: v }, 'int')} />
      <Slider label="Fill light" value={L.ambient} min={0} max={1} step={0.01} hint="Light bouncing around the room (lighter shadows)" onChange={(v) => set({ ambient: v }, 'amb')} />
      <Slider label="Colour" value={L.warmth} min={-1} max={1} step={0.01} ends={['Cool daylight', 'Warm lamp']} onChange={(v) => set({ warmth: v }, 'warm')} />
      <Slider label="Softness" value={L.softness} min={0} max={1} step={0.01} ends={['Hard sun', 'Soft window']} onChange={(v) => set({ softness: v }, 'soft')} />
    </Section>
  );
}

function describeAzimuth(a: number): string {
  const names = ['the right', 'top right', 'the top', 'top left', 'the left', 'bottom left', 'the bottom', 'bottom right'];
  return `${names[Math.round(((a % 360) + 360) % 360 / 45) % 8]} (${Math.round(a)}°)`;
}

function FinishSection(props: { project: Project }) {
  const F = props.project.finish;
  const style = getStyle(props.project.styleId);
  const set = (patch: Partial<Finish>, key: string) => edit((d) => void Object.assign(d.finish, patch), 'Finish', `finish-${key}`);
  return (
    <Section title="Finish" id="style-finish" collapsible onReset={() => edit((d) => void (d.finish = { ...DEFAULT_FINISH, ...style.finish }), 'Finish to style')} canReset>
      <ChoiceChips<Finish['mode']>
        value={F.mode}
        columns={3}
        options={[
          { value: 'clean', label: 'Digital', hint: 'Clean render, no camera or scanner look' },
          { value: 'scan', label: 'Scanned', hint: 'Flat-bed scanner: flat light, slight blur and dust' },
          { value: 'photo', label: 'Photographed', hint: 'Photo of the card on a table: lens falloff, grain, light' },
        ]}
        onChange={(v) => set({ mode: v }, 'mode')}
      />
      <Slider label="Vignette" value={F.vignette} min={0} max={1} step={0.01} onChange={(v) => set({ vignette: v }, 'vig')} />
      <Slider label="Grain" value={F.grain} min={0} max={1} step={0.01} onChange={(v) => set({ grain: v }, 'grain')} />
      <Toggle label="Show the table around the card" checked={F.showSurface} onChange={(v) => set({ showSurface: v }, 'surf')} />
    </Section>
  );
}

export function StylePanel() {
  const project = useStore((s) => s.project);
  return (
    <div className="sp">
      <StyleCards project={project} />
      <BackgroundSection project={project} />
      <LightingSection project={project} />
      <FinishSection project={project} />
    </div>
  );
}
