/**
 * Style tab: project style (switchable any time; layer overrides are kept), what every piece follows (skill, stuck down
 * with: EveryPiece.tsx) and the background card (with a picture of your own: CardPictureRow.tsx). Light, room, camera, the table and the paper look are in the Render tab (scene/ScenePanel).
 * OWNER: panels/viewport agent.
 */
import { MEASURED_GREY_BOARD } from '../../model/measuredPaper';
import { PostRow } from '../../post/PostRow';
import type { Draft } from 'immer';
import { PAPER } from '../../model/paperColours';
import type { Background, CutToolId, PaperTypeId, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { STYLES, getStyle } from '../../model/styles';
import { styleBackground } from '../../model/factory';
import { HANDMADE_PAPER, SHELF_PAPERS, getPaperType, isWatercolour, shelfPaperOf } from '../../model/papers';
import { cardFrom, cardOffSheet } from '../../papermill/actions';
import { sheetLabel, sheetsOf } from '../../papermill/sheets';
import { CUT_TOOLS } from '../../model/cutTools';
import { captureLayout } from '../../model/captureLayout';
import { beyondCard } from '../../model/cardShapes';
import { resolveCapture } from '../../model/capture';
import { applyProjectStyle } from '../../project/styleSwitch';
import { setCardBackground } from '../ai/assetActions';
import { cardPictureEmptyText } from '../ai/cardPicture';
import { UI_THEMES } from '../theme/themes';
import { Button, ColorSwatch, Select, Slider, CHRISTMAS_SWATCHES } from '../kit';
import { Section } from './controls';
import { WatercolourSurface } from './LookSections';
import { Setting } from '../level/Setting';
import { PinchRow } from './PinchRow';
import { LevelRoot } from '../level/LevelRoot';
import { CardPictureFraming } from './CardPictureFraming';
import { CardPictureRow } from './CardPictureRow';
import { CardShapeRow } from '../cardShape/CardShapeRow';
import { EveryPieceSection } from './EveryPiece';
import { pct, pctText } from './format';
import { skillName } from '../../model/skill';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useInterfaceLevel } from '../level/useInterfaceLevel';

const st = () => useStore.getState();

/** Deep equality that ignores key order (a stored background may list its keys in another order). */
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
            .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
        )
      : v;
export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

/** Does the card differ from what its style gives? ("Reset to style" is enabled only then.) */
export function cardDiffersFromStyle(project: Project): boolean {
  const bg = project.background;
  const { folds: _, ...paper } = bg.paper; // (which way its wrinkles are drawn is not a choice)
  return !sameJson({ ...styleBackground(bg, project.styleId), surface: bg.surface }, { ...bg, paper });
}

function edit(recipe: (d: Draft<Project>) => void, label: string, coalesce?: string) {
  st().updateProject(recipe, { label, coalesce });
}

/** (shared implementation: project/styleSwitch.ts) */
export { applyProjectStyle };

function StyleCards(props: { project: Project }) {
  const { project } = props;
  const theme = useStore((s) => s.ui.theme);
  const style = getStyle(project.styleId);
  const overridden = project.layers.filter((l) => Object.keys(l.look).some((k) => Object.keys((l.look as Record<string, object>)[k] ?? {}).length)).length;
  const themeDef = style.uiTheme ? UI_THEMES.find((t) => t.id === style.uiTheme) : undefined;
  return (
    <Section title="Project style" id="style-cards" level="simple" className="sp-styles">
      <Setting level="simple">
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
      {/* the cards clamp their text to two lines: the picked style's description in full */}
      <p className="pp-desc sp-active-desc">
        <b>{style.name}:</b> {style.description}
      </p>
      </Setting>
      <div className="pp-actions">
        {/* All settings only at Simple (the Style tab's budget is 7; a lone `more` row would be shown, not chipped): it does nothing
            until a piece was changed by hand, and then it stays */}
        <Setting level="all" keepWhen={overridden > 0}>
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
        </Setting>
        {themeDef && theme !== themeDef.id && (
          <Setting level="all">
          <Button size="sm" variant="plain" icon="palette" onClick={() => st().setUi({ theme: themeDef.id })} title="Switch the app's look to the theme that suits this style">
            UI: {themeDef.name}
          </Button>
          </Setting>
        )}
      </div>
    </Section>
  );
}

function BackgroundSection(props: { project: Project }) {
  const { project } = props;
  const bg = project.background;
  const style = getStyle(project.styleId);
  // the style's own card: what each setting below is compared with
  const own = styleBackground(bg, project.styleId);
  const set = (recipe: (b: Draft<Background>) => void, label: string, key?: string) => edit((d) => recipe(d.background), label, key ? `bg-${key}` : undefined);
  const images = Object.values(project.assets).filter((a) => a.kind === 'source' || a.kind === 'generated');
  const swatches = [...new Set([...style.palette, '#1d3557', '#7fb3d5', '#2f6d3f', '#e3ddcf', '#b58a5a', '#ecd9b0', PAPER.black, ...CHRISTMAS_SWATCHES])];
  // the card's edge only shows when something lies around the card (the table, the scanner bed, a backdrop)
  const capture = resolveCapture(project.finish), around = (room: ReturnType<typeof beyondCard>) => captureLayout(project.canvas, project.finish, capture, room).surround !== 'none';
  const edgeShows = !!bg.shape || around(beyondCard(project));
  // (would it, if the edge were picked now?)
  const couldShow = around({ px: 0, edge: true });
  // order: measured impact (plan 1.11): colour, picture, paper, age, wrinkles; the edge last (it often cannot show)
  return (
    <Section
      title="The card"
      id="style-bg"
      level="simple"
      sectionChanged={cardDiffersFromStyle(project)}
      collapsible
      onReset={() =>
        // (a printed picture stays on printable card; the old card's picture-swap memory is dropped;
        // the table it lies on belongs to the Render tab's camera and stays)
        edit((d) => {
          const cur = st().project.background;
          d.background = { ...styleBackground(cur, d.styleId), surface: cur.surface } as Draft<Background>;
        }, 'Card to style')
      }
      resetHint="Use the style's card colour, paper, edge, wrinkles and age again"
      canReset={cardDiffersFromStyle(project)}
    >
      <CardShapeRow project={project} />
      <Setting level="simple">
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
      </Setting>
      {/* one value, one Setting: the list of the card's pictures, choosing a file, taking it off */}
      <Setting level="simple">
      <Select
        label="Picture printed on the card"
        value={bg.imageAssetId ?? ''}
        options={[{ value: '', label: cardPictureEmptyText(images.length) }, ...images.map((a) => ({ value: a.id, label: a.name }))]}
        onChange={(v) => void setCardBackground(v || null)}
        hint="A picture printed full-bleed on the card itself (dark or coloured card is swapped for white card so the print shows)"
      />
      <CardPictureRow project={project} />
      </Setting>
      {/* where the picture sits and how far it is zoomed (owner answer card-picture-move) */}
      {bg.imageAssetId && <CardPictureFraming project={project} />}
      {/* the paper itself is one chip away at Simple: the style already chose one that suits it, while the colour and a picture
          of your own are what people come here for */}
      <Setting level="more" changed={bg.paper.type !== own.paper.type}>
      <Select<string>
        label="Card paper"
        value={bg.paper.sheetId ? `sheet:${bg.paper.sheetId}` : shelfPaperOf(bg.paper.type)}
        options={[
          ...SHELF_PAPERS.map((p) => ({ value: p.id as string, label: p.name, hint: p.description })),
          ...sheetsOf(project).map((h) => ({ value: `sheet:${h.id}`, label: `Your own: ${sheetLabel(h).toLowerCase()}`, hint: HANDMADE_PAPER.description })),
        ]}
        onChange={(v) => {
          if (v.startsWith('sheet:')) return cardFrom(v.slice(6));
          edit((d) => {
            cardOffSheet(d);
            const b = d.background;
            b.paper.type = v as PaperTypeId;
            if (getPaperType(b.paper.type).dyedThrough && !b.paper.tint) b.color = d.measuredAs && b.paper.type === 'greyboard' ? MEASURED_GREY_BOARD : getPaperType(b.paper.type).baseColor;
          }, 'Card paper');
        }}
      />
      {!bg.paper.sheetId && isWatercolour(bg.paper.type) && <WatercolourSurface value={bg.paper.type} onChange={(v) => set((b) => void (b.paper.type = v), 'Card paper')} />}
      </Setting>
      {/* Age is a plain amount (more to the right) */}
      <Setting level="more" changed={bg.paper.aging !== own.paper.aging}>
      <Slider label="Age" fx="age" value={bg.paper.aging} min={0} max={1} step={0.01} ends={['New', 'Old']} format={pct} valueText={pctText} hint="Yellowing, fading and wear" onChange={(v) => set((b) => void (b.paper.aging = v), 'Card age', 'aging')} />
      </Setting>
      {/* right = more crumpled, like the title says (UI-96) */}
      <Setting level="more" changed={bg.paper.wrinkle !== own.paper.wrinkle}>
      <Slider label="Wrinkles" fx="wrinkles" value={bg.paper.wrinkle} min={0} max={1} step={0.01} ends={['Flat', 'Crumpled']} format={pct} valueText={pctText} hint="Crumples and handling creases" onChange={(v) => set((b) => void ((b.paper.wrinkle = v), (b.paper.folds = 1)), 'Card wrinkles', 'wrinkle')} />
        <PinchRow target="card" />
      </Setting>
      <Setting level="more" changed={bg.edge !== own.edge}>
      <Select<CutToolId | 'clean'>
        label="Card edge"
        value={bg.edge}
        options={[{ value: 'clean', label: 'Clean (straight trimmed)' }, ...CUT_TOOLS.map((t) => ({ value: t.id, label: t.name, hint: t.description }))]}
        // (picked anew: from now on it is seen without a table too, Project.edgeSeen)
        onChange={(v) => edit((d) => void ((d.background.edge = v), (d.edgeSeen = 1)), 'Card edge')}
        hint={edgeShows || couldShow ? 'How the card itself was cut' : 'Shows only when the card lies on the table or the scanner bed (Light tab › Camera and table)'}
      />
      </Setting>
      <PostRow project={project} />
      {!edgeShows && bg.edge !== 'clean' && (couldShow ? (
        // (a card from before: drawn as it was saved)
        <p className="pp-desc sp-edge-note">
          Not visible now: this card is from when an edge showed only on a table, and it is drawn as it was.{' '}
          <Button size="sm" variant="plain" onClick={() => edit((d) => void (d.edgeSeen = 1), 'Show the card edge')}>Show the edge without a table</Button>
        </p>
      ) : (
        <p className="pp-desc sp-edge-note">Not visible now: the picture is just the card. Turn on the table in the Light tab to see the edge.</p>
      ))}
    </Section>
  );
}

/** Pointer to the Render tab, where lighting / finish / the table moved. */
function RenderTabLink() {
  return (
    <div className="pp-ovr-note sp-render-link" data-level-chrome="link">
      <span>Light, camera and table are in the Light tab</span>
      <Button size="sm" icon="light" onClick={() => st().setUi({ rightTab: 'scene' })} title="Open the Light tab: lamps, room, mood, camera, table and paper look">
        Light
      </Button>
    </div>
  );
}

/**
 * The overall skill is under the style cards, more than a window down. In All settings its level stands here with the way
 * to it; it holds no setting.
 */
function SkillJump(props: { project: Project }) {
  const { level } = useInterfaceLevel();
  if (level !== 'all') return null;
  const skill = effectiveDefault(props.project, 'skill');
  const own = Object.keys(props.project.pieceDefaults?.tasks ?? {}).length;
  return (
    <div className="sp-jump" data-level-chrome="link">
      <Button
        size="sm"
        title="Go to the Skill slider of the whole card"
        onClick={(e) => {
          const section = e.currentTarget.closest('.sp')?.querySelector<HTMLElement>('.sp-every');
          if (!section) return;
          // (the first is the section's own; the fold of the task faders has one too)
          const head = section.querySelector<HTMLElement>('.pp-sec-toggle:not(.sp-tasks-toggle)');
          if (head?.getAttribute('aria-expanded') === 'false') head.click();
          requestAnimationFrame(() => {
            section.scrollIntoView({ block: 'start' });
            section.querySelector<HTMLInputElement>('input[type="range"]')?.focus({ preventScroll: true });
          });
        }}
      >
        {`Skill of the whole card: ${skillName(skill)}${own ? `, ${own} ${own === 1 ? 'task' : 'tasks'} on ${own === 1 ? 'its' : 'their'} own` : ''} ▾`}
      </Button>
    </div>
  );
}

export function StylePanel() {
  const project = useStore((s) => s.project);
  return (
    <div className="sp">
      <LevelRoot id="style" sectionOrder={['style-cards', 'style-defaults', 'style-bg']}>
      <SkillJump project={project} />
      <StyleCards project={project} />
      {/* what every piece follows (skill, stuck down with): above the card, which changes less than it does */}
      <EveryPieceSection project={project} />
      <BackgroundSection project={project} />
      <div className="sp-render-wrap">
        <RenderTabLink />
      </div>
      </LevelRoot>
    </div>
  );
}
