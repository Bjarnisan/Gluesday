/**
 * Render tab ("Render environment"): where the card is photographed. Sections, in the order of how much each
 * changes the picture: Presets, Mood (exposure, warmth, the ONE white-balance control), Camera (the capture: look
 * gallery, its controls, table; CaptureGallery / CaptureControls, laid out by captureUi), Lights (LightPad + evenness
 * + light list + editor), Paper (texture, handling marks) and Room (incl. the photographer for hand-held captures,
 * and a More fold for the settings that barely show). Every section shows
 * when it differs from the style's scene and can go back to it; "Style's scene" resets everything.
 * Edits go through sceneOps (undo steps / coalescing there). Old cards (no rig) show the values of
 * their classic lamp (resolveRig); the first edit creates the rig in that same undo step.
 */
import { useContext, useEffect, useMemo, useState } from 'react';
import { PaneActiveContext } from '../paneActive';
import type { FairyPalette, LightKind } from '../../../model/types';
import { endCoalesce, useStore } from '../../../state/store';
import { engine } from '../../../engine/Engine';
import { styleScene } from '../../../model/factory';
import { getStyle } from '../../../model/styles';
import { AUTHOR_KEY_AZ, ENVIRONMENTS, GRADE_CHIPS, GRADE_MAX, GRADE_MIN, LIGHT_KINDS, LIGHT_KIND_ORDER, MAX_DIST_MM, MAX_FILLS, MIN_DIST_MM, WB_K_MIN, environmentMeta } from '../../../model/sceneData';
import {
  SCENE_PRESETS,
  SCENE_SECTIONS,
  cardUnevenness,
  changedSections,
  presetStatus,
  resolveRig,
  sceneLights,
  unevennessWord,
  wrap360,
  type SceneLightView,
  type SceneSection,
  type SceneState,
} from '../../../model/scene';
import { captureLighting, deviceWhiteBalanceAvailable, renderableCapture, resolveCapture, whiteBalanceChoice, type CaptureFeature, type WhiteBalanceChoice } from '../../../model/capture';
import { Button, ChoiceChips, IconButton, Select, Slider, StickyNote, Toggle, type IconName } from '../../kit';
import { NumField, OvrLabel, Section } from '../controls';
import { KelvinSlider, kelvinCss, kelvinText } from './KelvinSlider';
import { LightPad, directionWord, distanceText, lightLabel } from './LightPad';
import { SceneSwatch } from './SceneSwatch';
import { EnvThumb } from './EnvThumb';
import { CaptureGallery } from './CaptureGallery';
import { CaptureControls, SegChips } from './CaptureControls';
import { deviceWhiteBalanceDrawn, useCaptureCaps, type UiCaptureCaps } from './captureCaps';
import { cameraLayout, type CapturePatch } from './captureUi';
import { setRenderView } from '../../menus/actions';
import { Setting } from '../../level/Setting';
import { LevelRoot } from '../../level/LevelRoot';
import { PeekLink } from '../../level/PeekLink';
import { useInterfaceLevel } from '../../level/useInterfaceLevel';
import { EDGE_SHADOW_MAX, EDGE_SHADOW_STEP, edgeShadowText, edgeShadowWord } from '../../../render/edgeOcclusion';
import { EDGE_FIBRES_MAX, EDGE_FIBRES_STEP, edgeFibresText, edgeFibresWord } from '../../../render/edgeFibres';
import {
  addLight,
  applyScenePreset,
  duplicate,
  lightKey,
  makeMainLight,
  pickCaptureMode,
  remove,
  resetScene,
  setCapture,
  setEvenness,
  setKind,
  setLight,
  setMood,
  setPaperLook,
  setRoom,
  setShadowFill,
  setWhiteBalance,
  toggleLight,
  SECTION_NAME,
} from './sceneOps';
import { CandleSetting } from '../../candle/CandleControls';
import './scene.css';

export { SURFACES } from './CaptureControls';

/** Low-resolution live preview while a slider or the pad is dragged (full render on release); one undo step per drag. */
function startInteractive() {
  engine.setInteracting(true);
  const off = () => {
    engine.setInteracting(false);
    endCoalesce();
    window.removeEventListener('pointerup', off);
    window.removeEventListener('pointercancel', off);
  };
  window.addEventListener('pointerup', off);
  window.addEventListener('pointercancel', off);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedPct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

function sectionTitle(text: string, sec: SceneSection, changed: boolean) {
  return <OvrLabel text={text} overridden={changed} onReset={() => resetScene(sec)} hint={`${text}: changed from the style's scene — click to use the style's again`} />;
}

/** What lights the card instead of the Lights and Room sections (the capture's lighting replacement), or null. */
interface LampInfo {
  title: string;
  text: string;
  button: { label: string; hint: string; patch: CapturePatch; undo: string };
}
function lampInfo(c: CaptureSettingsView): LampInfo | null {
  const r = captureLighting(c).replaceWith;
  if (!r) return null;
  const camera = { label: 'Use a camera', hint: 'Photograph the card with a camera instead, so these lights and the room are used', patch: { mode: 'camera' } as CapturePatch, undo: 'Camera: Digital camera' };
  if (r === 'scanner-lamp' || r === 'copier-lamp') return { title: 'Scanner lamp and lid', text: '(set by the Scanner in the Camera section). Your lights and room are kept for the cameras and Clean.', button: camera };
  if (r === 'flat') return { title: 'Flat light (90s computer art)', text: '(set in the Camera section). Your lights and room are kept.', button: { label: 'Use my lights', hint: 'Light the computer art with these lights', patch: { retro: { light: 'mine' } }, undo: '90s computer art: My lights' } };
  if (c.mode === 'render' && c.render.variant !== 'early3d') return { title: 'Studio light (Digital render)', text: '(set in the Camera section). Your lights and room are kept.', button: { label: 'Use my lights', hint: 'Light the render with these lights', patch: { render: { light: 'mine' } }, undo: 'Digital render: My lights' } };
  return { title: 'Studio light (Digital render)', text: '(set in the Camera section). Your lights and room are kept for the cameras.', button: camera };
}
type CaptureSettingsView = ReturnType<typeof resolveCapture>;

/**
 * Banner of the Lights / Room sections while the capture brings its own light (the scanner's lamp and lid; in later
 * phases the studio light of Digital render and the flat light of 90s computer art).
 */
function LampNote(props: { info: LampInfo; shipped: ReadonlySet<CaptureFeature>; scope: 'scene-lights' | 'scene-room'; linkText: string }) {
  const { info } = props;
  // "Use a camera" picks the camera like its gallery tile (a shipped camera type)
  const go = () => (info.button.patch.mode === 'camera' ? pickCaptureMode('camera', props.shipped) : setCapture(info.button.patch, info.button.undo));
  return (
    <StickyNote className="sc-scan-note" seed="scan-note">
      <span>
        <b>{info.title}</b> {info.text} <PeekLink scope={props.scope}>{props.linkText}</PeekLink>
      </span>
      <Button size="sm" onClick={go} title={info.button.hint}>
        {info.button.label}
      </Button>
    </StickyNote>
  );
}

// ------------------------------------------------------------------------------------------ presets

function PresetsSection(props: { scene: SceneState; def: SceneState; shipped: ReadonlySet<CaptureFeature> }) {
  const status = presetStatus(props.scene, props.def);
  const scanning = resolveCapture(props.scene.finish).mode === 'scanner';
  const classic = !props.scene.lighting.rig;
  return (
    <Section title="Light presets" id="scene-presets" level="simple" collapsible className="sc-sec">
      <Setting level="simple">
      <p className="pp-desc">Where the card is photographed. Pick a look, then fine-tune below — presets set the lights, room and mood; the camera and table stay.</p>
      {classic && <p className="pp-desc sc-classic">This card still uses the classic single lamp. Pick a preset, or change any light, to use the new render environment.</p>}
      <div className="sc-presets">
        {SCENE_PRESETS.map((p, i) => {
          const active = status.id === p.id;
          return (
            <Button key={p.id} className={`sc-preset ${active ? 'is-current' : ''}`} active={active} onClick={() => applyScenePreset(p.id)} title={`${p.name}: ${p.description}`} seed={p.id}>
              <SceneSwatch lighting={p.lighting} mode={p.camera.mode} surface={p.surface} tilt={((i * 37) % 5) - 2} />
              <span className="sc-preset-name">
                {active && <span className="sc-tick" aria-hidden>✓ </span>}
                {p.name}
              </span>
              <span className="sc-preset-desc">{p.description}</span>
              {active && status.changed && <span className="sc-preset-badge">changed</span>}
            </Button>
          );
        })}
      </div>
      {/* presets never change the camera (lead decision 6): the scanner lamp alone is not a scan */}
      {status.id === 'scanner' && !scanning && props.shipped.has('scanner') && (
        <p className="pp-desc sc-note">
          This is the scanner&apos;s lamp and lid; the camera still takes a photo.{' '}
          <Button size="sm" onClick={() => pickCaptureMode('scanner', props.shipped)} title="Camera ▸ Scanner: a real flatbed scan (even light, slight blur and dust, no vignette)">
            Also scan the card
          </Button>
        </p>
      )}
      </Setting>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ lights

const KIND_HINT: Partial<Record<LightKind, string>> = {
  lamp: 'Table or ceiling lamp: warm, fairly soft',
  softbox: 'Photo softbox: neutral and very soft',
  window: 'Window daylight: cool and soft',
  sun: 'Direct sun: far away, crisp shadows',
  candle: 'Candle: very warm, close and gentle',
  fairy: 'Tree lights: many small coloured glows, no shadow',
  fire: 'Fireplace: deep orange glow from low down',
};

/** `name` is the light's label in its list (lightLabel: a repeated kind is numbered, "Window 2"). */
function LightRow(props: { l: SceneLightView; name: string; selected: boolean; onSelect: () => void; disabled?: boolean }) {
  const { l, name } = props;
  const sub = l.main ? 'main · casts the shadows' : `${l.on ? '' : 'off · '}from ${directionWord(l.azimuthDeg)}${l.shadows ? ' · 2nd shadow' : ''}`;
  return (
    <div
      id={`sc-light-${l.id}`}
      className={`lp-row sc-light ${props.selected ? 'is-selected' : ''} ${l.on ? '' : 'is-off'}`}
      role="option"
      aria-selected={props.selected}
      onClick={props.onSelect}
    >
      <span className="sc-light-dot" style={{ background: kelvinCss(l.kelvin, 0.1) }} aria-hidden />
      <span className="lp-name">
        <span className="lp-name-text">{name}</span>
        <span className="sc-light-sub">{sub}</span>
      </span>
      <span className="sc-light-k">{Math.round(l.kelvin / 50) * 50} K</span>
      {l.main ? (
        <span className="sc-light-main">main</span>
      ) : (
        <span onClick={(e) => e.stopPropagation()}>
          <IconButton size="sm" variant="plain" icon={l.on ? 'eye' : 'eye-off'} label={l.on ? `Switch the ${name.toLowerCase()} off` : `Switch the ${name.toLowerCase()} on`} active={!l.on} disabled={props.disabled} onClick={() => toggleLight(l.id)} />
        </span>
      )}
    </div>
  );
}

const distT = (mm: number) => Math.log(mm / MIN_DIST_MM) / Math.log(MAX_DIST_MM / MIN_DIST_MM);
const tDist = (t: number) => MIN_DIST_MM * Math.pow(MAX_DIST_MM / MIN_DIST_MM, t);

/** The near distance each light had before "Far away" was ticked, so unticking puts it back (per light and kind). */
const nearMm = new Map<string, number>();

const KELVIN_HINT = 'Colour temperature of this light, in kelvin';
/** While the white balance is "My mood" the picture keeps white paper white, so a light's colour barely shows. */
const KELVIN_HINT_MOOD = 'The camera keeps white paper white: use Mood › Warmth, or White balance › By hand, to see light colours';

/** `own`: the same light in the style's scene (undefined for a light the user added, which is a change of the list itself). */
function LightEditor(props: { l: SceneLightView; own: SceneLightView | undefined; lights: SceneLightView[]; wb: WhiteBalanceChoice }) {
  const { l, own } = props;
  const far = l.distanceMm >= 1e6;
  const shadowOwner = props.lights.find((x) => !x.main && x.id !== l.id && x.shadows);
  const canShadow = LIGHT_KINDS[l.kind].canShadow;
  const k = (f: string) => lightKey(l.id, f);
  const nearKey = `${l.id}:${l.kind}`;
  return (
    <div className="sc-editor">
      <div className="pp-sub">
        {lightLabel(l, props.lights)} {l.main ? '(main light)' : ''}
      </div>
      <div className="sc-kinds" role="group" aria-label="Kind of light">
        {LIGHT_KIND_ORDER.map((kind) => {
          const def = LIGHT_KINDS[kind];
          const blocked = l.main && !def.canShadow;
          return (
            <IconButton
              key={kind}
              size="sm"
              icon={def.icon as IconName}
              active={l.kind === kind}
              disabled={blocked}
              label={blocked ? `${def.name} (not as the main light: it casts no shadow)` : `${def.name} — ${KIND_HINT[kind] ?? ''}`}
              onClick={() => l.kind !== kind && setKind(l.id, kind)}
            />
          );
        })}
      </div>
      <KelvinSlider label="Colour" hint={props.wb === 'mood' ? KELVIN_HINT_MOOD : KELVIN_HINT} kelvin={l.kelvin} onChange={(v) => setLight(l.id, { kelvin: v }, 'Light colour', k('kelvin'))} />
      <Slider
        label="Distance"
        fx="distance"
        value={far ? 1 : distT(l.distanceMm)}
        min={0}
        max={1}
        step={0.005}
        disabled={far}
        ends={['Close', 'Across the room']}
        format={() => distanceText(l.distanceMm)}
        valueText={() => (far ? 'far away' : `${(l.distanceMm / 1000).toFixed(2)} metres`)}
        hint="Close lights fall off across the card (one side brighter); far lights light it evenly"
        onChange={(t) => setLight(l.id, { distanceMm: Math.round(tDist(t) / 10) * 10 }, 'Light distance', k('dist'))}
      />
      <Toggle
        label="Far away (like the sun)"
        checked={far}
        hint="Parallel light: even across the card, crisp shadows"
        onChange={(v) => {
          if (v) {
            if (!far) nearMm.set(nearKey, l.distanceMm);
            setLight(l.id, { distanceMm: 1e9 }, 'Light far away');
          } else {
            const kindMm = LIGHT_KINDS[l.kind].distanceMm;
            setLight(l.id, { distanceMm: nearMm.get(nearKey) ?? (kindMm >= 1e6 ? 2500 : kindMm) }, 'Light nearer');
          }
        }}
      />
      <Setting level="all" changed={!!own && differ(l.intensity, own.intensity)}>
      <Slider
        label="Strength"
        fx="strength"
        value={l.intensity}
        min={l.main ? 0.2 : 0}
        max={l.main ? 2 : 1}
        step={0.01}
        ends={l.main ? ['Gentle', 'Strong shadows'] : ['Faint', 'Like the main light']}
        format={l.main ? (v) => `${v.toFixed(2)}×` : pct}
        onChange={(v) => setLight(l.id, { intensity: v }, 'Light strength', k('int'))}
      />
      </Setting>
      <Setting level="all" changed={!!own && differ(l.softness, own.softness)}>
      <Slider label="Softness" fx="softness" value={l.softness} min={0} max={1} step={0.01} ends={['Hard, crisp', 'Soft, like a window']} format={pct} onChange={(v) => setLight(l.id, { softness: v }, 'Light softness', k('soft'))} />
      </Setting>
      {!l.main && (
        <>
          <Toggle label="On" checked={l.on} onChange={() => toggleLight(l.id)} />
          <Setting level="all" changed={!!own && l.shadows !== own.shadows}>
          <Toggle
            label="Casts a second shadow"
            checked={l.shadows}
            disabled={!canShadow || (!l.shadows && !!shadowOwner)}
            hint={
              !canShadow
                ? 'Tree lights are too small and many to cast a clear shadow'
                : shadowOwner && !l.shadows
                  ? `Only one extra light casts a shadow: the ${lightLabel(shadowOwner, props.lights).toLowerCase()} has it (untick it there first)`
                  : 'A second, fainter shadow from this light (costs a little speed)'
            }
            onChange={(v) => setShadowFill(l.id, v)}
          />
          </Setting>
        </>
      )}
    </div>
  );
}

/** The two values are not the same number (beyond rounding). */
const differ = (a: number, b: number) => Math.abs(a - b) > 1e-6;

function LightsSection(props: { scene: SceneState; def: SceneState; changed: boolean; sel: string; setSel: (id: string) => void; aspect: number; lamp: LampInfo | null; shipped: ReadonlySet<CaptureFeature>; flash: boolean; unevenness: number; styleId: string }) {
  const L = props.scene.lighting;
  const lights = sceneLights(L);
  const r = resolveRig(L);
  const wb = whiteBalanceChoice(resolveCapture(props.scene.finish), L.rig);
  const l = lights.find((x) => x.id === props.sel) ?? lights[0];
  const full = lights.length >= 1 + MAX_FILLS;
  const scanned = !!props.lamp;
  // [RV8] the rig loop holds 4 lights: with all 4 on, the camera flash takes the dimmest extra light's slot
  const flashTakesSlot = props.flash && lights.filter((x) => x.on).length >= 1 + MAX_FILLS;
  const word = unevennessWord(props.unevenness);
  const far = l.distanceMm >= 1e6;
  // what differs from the style's own lights, setting by setting (the chip counts it at Simple)
  const own = sceneLights(props.def.lighting);
  const ownKey = own[0];
  const aimed = differ(lights[0].azimuthDeg, ownKey.azimuthDeg) || differ(lights[0].elevationDeg, ownKey.elevationDeg);
  const aim = ({ azimuthDeg: _a, elevationDeg: _e, ...rest }: SceneLightView) => rest;
  const relit = JSON.stringify([aim(lights[0]), ...lights.slice(1)]) !== JSON.stringify([aim(ownKey), ...own.slice(1)]);
  const move = (patch: Parameters<typeof setLight>[1], f: string) => setLight(l.id, patch, 'Move light', lightKey(l.id, f));
  return (
    <Section
      title={sectionTitle('Lights', 'lights', props.changed)}
      id="scene-lights"
      level="simple"
      sectionChanged={props.changed}
      collapsible
      className="sc-sec"
      onReset={() => resetScene('lights')}
      canReset={props.changed}
      resetHint="Use the style's lights again"
    >
      {props.lamp && <LampNote info={props.lamp} shipped={props.shipped} scope="scene-lights" linkText="show my lights" />}
      {flashTakesSlot && <p className="pp-desc sc-note sc-flash-note">The flash uses one light slot: your dimmest extra light is off while it is on.</p>}
      <fieldset className="sc-fieldset" disabled={scanned}>
        <Setting level="more" changed={aimed}>
        <div className="sc-light-top">
          <LightPad lights={lights} selected={l.id} onSelect={props.setSel} aspect={props.aspect} disabled={scanned} />
          <div className="sc-pad-side">
            <div className="sc-pad-name">{lightLabel(l, lights)}</div>
            <div className="sc-pad-role">{l.main ? 'main light, casts the shadows' : 'extra light'}</div>
            <NumField label="Direction" ariaLabel="Light direction (degrees)" value={Math.round(l.azimuthDeg)} step={5} min={-720} max={720} digits={0} suffix="°" hint="0° = from the right, 90° = from the top" onChange={(v) => move({ azimuthDeg: wrap360(v) }, 'pos')} />
            <NumField label="Height" ariaLabel="Light height (degrees)" value={Math.round(l.elevationDeg)} step={5} min={5} max={90} digits={0} suffix="°" hint="5° = low, long shadows; 90° = straight overhead" onChange={(v) => move({ elevationDeg: v }, 'el')} />
            {/* the distance is the Distance slider in the light's editor below: one control for one setting */}
            {far && <div className="sc-pad-far">Distance: far</div>}
          </div>
        </div>
        {getStyle(props.styleId).depthScale < 0.5 && <p className="pp-desc sc-note">Flat card: the light mostly sets the small edge shadows. Raised pieces (foam pads, 2.5D styles) show it more.</p>}
        </Setting>
        <Setting level="more" changed={differ(r.unevenness, resolveRig(props.def.lighting).unevenness)}>
        <p className="pp-desc sc-uneven" data-evenness={word}>
          {L.rig ? `Across the card: ±${(props.unevenness * 100).toFixed(1)}% (${word})` : 'Classic lamp: perfectly even across the card'}
        </p>
        {/* the title names the even end: the thumb sits at 1 - the stored unevenness (how far the light may drift across the card), so right = more even */}
        <Slider
          label="Evenness"
          fx="evenness"
          value={1 - r.unevenness}
          min={0}
          max={1}
          step={0.01}
          ends={['Natural', 'Even']}
          format={pct}
          valueText={(v) => `${Math.round(v * 100)} percent even`}
          hint="How much the light may drift across the card (close lamps light one side more, like a real photo). Even = perfectly flat."
          onChange={(v) => setEvenness(1 - v)}
        />
        </Setting>
        <Setting level="more" changed={relit}>
        <div
          className="sc-lights"
          role="listbox"
          aria-label="Lights"
          tabIndex={0}
          aria-activedescendant={`sc-light-${l.id}`}
          onKeyDown={(e) => {
            const i = lights.findIndex((x) => x.id === l.id);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              props.setSel(lights[(i + (e.key === 'ArrowDown' ? 1 : lights.length - 1)) % lights.length].id);
            }
          }}
        >
          {lights.map((x) => (
            <LightRow key={x.id} l={x} name={lightLabel(x, lights)} selected={x.id === l.id} onSelect={() => props.setSel(x.id)} disabled={scanned} />
          ))}
        </div>
        <div className="sc-light-actions">
          <Select<'' | LightKind>
            value=""
            disabled={full}
            hint={full ? `Up to ${1 + MAX_FILLS} lights (keeps rendering fast)` : 'Add another light'}
            options={[{ value: '', label: full ? `${1 + MAX_FILLS} lights (the most)` : '+ Add a light…' }, ...LIGHT_KIND_ORDER.map((kind) => ({ value: kind, label: LIGHT_KINDS[kind].name, hint: KIND_HINT[kind] }))]}
            onChange={(kind) => {
              if (!kind) return;
              const id = addLight(kind);
              if (id) props.setSel(id);
            }}
          />
          <div className="pp-actions">
            <Button size="sm" icon="duplicate" disabled={full} title="Copy the selected light (a little further round)" onClick={() => {
              const id = duplicate(l.id);
              if (id) props.setSel(id);
            }}>
              Copy
            </Button>
            <Button size="sm" disabled={l.main || !LIGHT_KINDS[l.kind].canShadow} title={l.main ? 'This is the main light' : !LIGHT_KINDS[l.kind].canShadow ? 'Tree lights cannot be the main light (no shadow)' : 'Make this the main light: it casts the shadows'} onClick={() => {
              makeMainLight(l.id);
              props.setSel('key');
            }}>
              Make main
            </Button>
            <Button size="sm" icon="trash" disabled={l.main} title={l.main ? 'The main light cannot be removed' : 'Remove this light'} onClick={() => {
              remove(l.id);
              props.setSel('key');
            }}>
              Remove
            </Button>
          </div>
        </div>
        <LightEditor l={l} own={own.find((x) => x.id === l.id)} lights={lights} wb={wb} />
        </Setting>
      </fieldset>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ room

const PALETTES: { value: FairyPalette; label: string }[] = [
  { value: 'warm', label: 'Warm white' },
  { value: 'multi', label: 'Coloured' },
  { value: 'cool', label: 'Cool white' },
];

function RoomSection(props: { scene: SceneState; def: SceneState; changed: boolean; lamp: LampInfo | null; shipped: ReadonlySet<CaptureFeature> }) {
  const L = props.scene.lighting;
  const r = resolveRig(L);
  const env = environmentMeta(r.environmentId);
  const own = resolveRig(props.def.lighting);
  const { level } = useInterfaceLevel();
  const follow = r.envRotationDeg === null;
  const mode = resolveCapture(props.scene.finish).mode;
  const handheld = mode === 'camera' || mode === 'phone' || mode === 'film';
  const turnAndTreeLights = (
    <>
      <Toggle label="Room turns with the main light" checked={follow} hint="Keeps the room's bright side behind the main light" onChange={(v) => setRoom({ envRotationDeg: v ? null : wrap360(L.azimuthDeg - AUTHOR_KEY_AZ) }, v ? 'Room follows light' : 'Room fixed')} />
      {!follow && <Slider label="Room rotation" fx="rotation" value={r.envRotationDeg ?? 0} min={0} max={359} step={1} format={(v) => `${Math.round(v)}°`} onChange={(v) => setRoom({ envRotationDeg: v }, 'Room rotation', 'scene:room:rot')} />}
      {env.hasFairy && (
        <>
          <Slider label="Tree lights in the room" fx="treeLights" value={r.fairyLights} min={0} max={1.5} step={0.01} ends={['Off', 'Bright']} format={pct} hint="Shows only in shiny pieces (foil, glitter)" onChange={(v) => setRoom({ fairyLights: v }, 'Tree lights', 'scene:room:fairy')} />
          <ChoiceChips<FairyPalette> value={r.fairyPalette} columns={3} options={PALETTES} onChange={(v) => setRoom({ fairyPalette: v }, 'Tree light colours')} />
        </>
      )}
    </>
  );
  return (
    <Section title={sectionTitle('Room', 'room', props.changed)} id="scene-room" level="simple" sectionChanged={props.changed} collapsible className="sc-sec" onReset={() => resetScene('room')} canReset={props.changed} resetHint="Use the style's room again">
      {props.lamp && <LampNote info={props.lamp} shipped={props.shipped} scope="scene-room" linkText="show my room" />}
      <fieldset className="sc-fieldset" disabled={!!props.lamp}>
        <p className="pp-desc">The room around the card: it tints the shadows and is what foil, glitter and glossy paper reflect.</p>
        <Setting level="more" changed={r.environmentId !== own.environmentId}>
        <div className="sc-envs" role="group" aria-label="Room">
          {ENVIRONMENTS.map((e) => (
            <Button key={e.id} className="sc-env" active={e.id === r.environmentId} title={`${e.name}: ${e.description}`} seed={e.id} onClick={() => e.id !== r.environmentId && setRoom({ environmentId: e.id }, `Room: ${e.name}`)}>
              <EnvThumb id={e.id} />
              <span className="sc-env-name">{e.name}</span>
            </Button>
          ))}
        </div>
        </Setting>
        <Setting level="more" changed={differ(L.ambient, props.def.lighting.ambient)}>
        <Slider label="Room light" fx="roomLight" value={L.ambient} min={0} max={1} step={0.01} ends={['Deep shadows', 'Light shadows']} format={pct} hint="Light bouncing around the room" onChange={(v) => setRoom({ ambient: v }, 'Room light', 'scene:room:amb')} />
        </Setting>
        <Setting level="more" changed={differ(r.reflection, own.reflection)}>
        <Slider label="Reflections" fx="reflections" value={r.reflection} min={0} max={1.5} step={0.01} ends={['Matte', 'Mirror-like']} format={(v) => (Math.abs(v - 1) < 0.005 ? 'natural' : pct(v))} hint="How strongly shiny papers (foil, glitter, gloss) mirror the room" onChange={(v) => setRoom({ reflection: v }, 'Reflections', 'scene:room:refl')} />
        </Setting>
        {/* (UI-M1) the photographer is part of the room: stored in the rig, set by presets, marked and reset with the
            Room (lead decisions 6 and 8). Shown only for hand-held captures (camera, phone, film): the others have none. */}
        {handheld && (
          <Setting level="more" changed={r.photographer !== own.photographer}>
          <Toggle
            label="Photographer in the room"
            checked={r.photographer}
            hint="The person taking the photo shades the near edge of the card a little and shows in foil and glossy paper"
            onChange={(v) => setRoom({ photographer: v }, v ? 'Room: Photographer in' : 'Room: Photographer out')}
          />
          </Setting>
        )}
        {/* the settings that barely change the picture: the room's turn, and the tree lights (they only show as reflections) */}
        <Setting level="all" changed={r.envRotationDeg !== own.envRotationDeg || differ(r.fairyLights, own.fairyLights) || r.fairyPalette !== own.fairyPalette}>
        {/* a changed one can be opened by the chip at Simple: then the chip is the fold (a chip and a fold never show together) */}
        {level === 'simple' ? (
          <div className="sc-more">{turnAndTreeLights}</div>
        ) : (
        <details className="sc-room-more">
          <summary className="pk-btn pk-btn-plain pk-size-sm sc-more-btn" title="More settings for the room">
            <span className="pp-caret" aria-hidden>
              ▾
            </span>
            <span className="pk-btn-label">More…</span>
          </summary>
          <div className="sc-more">{turnAndTreeLights}</div>
        </details>
        )}
        </Setting>
      </fieldset>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ mood

const WB_OPTIONS: { value: WhiteBalanceChoice; label: string; hint: string }[] = [
  // (UI-L8) short chip labels (one line in the 322 px panel); the full name leads the tooltip
  { value: 'mood', label: 'My mood', hint: 'Keep my mood: white paper stays white under any lamp, and the Mood (Christmas warmth) colours the picture' },
  { value: 'device', label: 'Device', hint: 'Like the real device: the camera, film or scanner decides the white, as a real one would: film goes orange under lamps, a phone a little cool' },
  { value: 'manual', label: 'By hand', hint: 'Set by hand: a fixed white balance in kelvin: warm lamps look warmer, daylight bluer' },
];
const CLEAN_NO_DEVICE = 'Clean shows your colours exactly';

/**
 * [L3][R6] The ONE white-balance control: Keep my mood | Like the real device | Set by hand (+ the Kelvin slider).
 * Writes both fields in one undo step (setWhiteBalance). Counts toward Mood's changed mark and reset [RV3].
 */
function WhiteBalanceControl(props: { scene: SceneState; choice: WhiteBalanceChoice; clean: boolean; deviceDrawn: boolean; storedDevice: boolean }) {
  const r = resolveRig(props.scene.lighting);
  // "Like the real device" is off in Clean [L3], and before the renderer draws it (today's finish pass)
  const deviceWhy = props.clean ? `Like the real device: not in Clean. ${CLEAN_NO_DEVICE}` : !props.deviceDrawn ? 'Like the real device: not available in this version yet' : null;
  return (
    <div className="sc-wb" id="sc-wb">
      <div className="pk-field-label sc-wb-label">White balance</div>
      <SegChips
        label="White balance"
        value={props.choice}
        columns={3}
        className="sc-wb-chips"
        options={WB_OPTIONS.map((o) => (o.value === 'device' && deviceWhy ? { ...o, disabled: true, hint: deviceWhy } : o))}
        onChange={(v) => setWhiteBalance(v as WhiteBalanceChoice)}
      />
      {props.clean && props.storedDevice && <p className="pp-desc sc-note">{CLEAN_NO_DEVICE}; the device&apos;s white balance comes back with a camera, film or scanner.</p>}
      {props.choice === 'manual' && <KelvinSlider label="Camera white balance" kelvin={r.whiteBalanceK} min={WB_K_MIN} onChange={(v) => setMood({ whiteBalanceK: v }, 'White balance: Kelvin', 'scene:mood:wb')} />}
    </div>
  );
}

/**
 * Short chip label of a preset's own mood ("Fireside" for "Cosy fireside"): the first word of its name, or its last
 * when the first is already a chip ("Cosy"), so two chips never share a label. The full name is in the chip's hint.
 */
export function moodChipLabel(presetName: string, taken: readonly string[]): string {
  const words = presetName.split(' ');
  const last = words[words.length - 1];
  const candidates = [words[0], last.charAt(0).toUpperCase() + last.slice(1), presetName];
  return candidates.find((c) => !taken.includes(c)) ?? presetName;
}

function MoodSection(props: { scene: SceneState; changed: boolean; deviceDrawn: boolean }) {
  const r = resolveRig(props.scene.lighting);
  const cap = resolveCapture(props.scene.finish);
  const choice = whiteBalanceChoice(cap, props.scene.lighting.rig);
  const device = choice === 'device';
  // the preset's own mood when it is none of the chips (Fireside +60%, Daylight +10%, ...): a chip
  // of its own, so the section never looks unset right after picking a preset (critic light-L8)
  const pre = SCENE_PRESETS.find((p) => p.id === props.scene.lighting.rig?.presetId);
  const preGrade = pre?.lighting.rig?.grade;
  const chips: { label: string; grade: number; hint?: string }[] = GRADE_CHIPS.map((c) => ({ label: c.label, grade: c.grade }));
  if (pre && preGrade !== undefined && !chips.some((c) => Math.abs(c.grade - preGrade) < 0.02)) {
    chips.push({ label: moodChipLabel(pre.name, chips.map((c) => c.label)), grade: preGrade, hint: `${pre.name} mood: colour grade ${signedPct(preGrade)}` });
  }
  const chip = chips.find((c) => Math.abs(c.grade - r.grade) < 0.02)?.label ?? '';
  return (
    <Section title={sectionTitle('Mood', 'mood', props.changed)} id="scene-mood" level="simple" sectionChanged={props.changed} collapsible className="sc-sec sc-mood" onReset={() => resetScene('mood')} canReset={props.changed} resetHint="Use the style's mood again">
      {/* Exposure changes the picture most, so it comes first (the device does not switch it off) */}
      <Setting level="simple">
      <Slider label="Exposure" fx="exposure" value={r.exposureEv} min={-1} max={1} step={0.05} ends={['Darker', 'Brighter']} format={(v) => `${v >= 0 ? '+' : ''}${Math.round((2 ** v - 1) * 100)}%`} hint="Brighter or darker picture" onChange={(v) => setMood({ exposureEv: v }, 'Exposure', 'scene:mood:ev')} />
      </Setting>
      {/* [RV4] under "Like the real device" the grade is not applied: Warmth and its chips are off */}
      <Setting level="simple">
      <fieldset className="sc-fieldset sc-mood-grade" disabled={device} title={device ? 'The device decides the colour' : undefined}>
        <ChoiceChips<string> value={chip} columns={2} options={chips.map((c) => ({ value: c.label, label: c.label, hint: c.hint ?? `Colour grade ${signedPct(c.grade)}` }))} onChange={(v) => {
          const c = chips.find((x) => x.label === v);
          if (c) setMood({ grade: c.grade }, `Mood: ${c.label}`);
        }} />
        <div className="sc-grad">
          <Slider
            label="Warmth"
            fx="warmth"
            value={r.grade}
            min={GRADE_MIN}
            max={GRADE_MAX}
            step={0.01}
            disabled={device}
            ends={['Frosty blue', 'Candle warm']}
            format={device ? () => 'by the device' : signedPct}
            valueText={(v) => (device ? 'The device decides the colour' : `${signedPct(v)} warmth`)}
            hint={device ? 'The device decides the colour (White balance: Like the real device)' : 'The colour grade of the picture: frosty blue to candle warm'}
            onChange={(v) => setMood({ grade: v }, 'Warmth', 'scene:mood:grade')}
          />
        </div>
      </fieldset>
      </Setting>
      {device && (
        <p className="pp-desc sc-note sc-device-note">
          The device decides the colour. <PeekLink scope="scene-mood">change in White balance</PeekLink>
        </p>
      )}
      <Setting level="more">
      <WhiteBalanceControl scene={props.scene} choice={choice} clean={!deviceWhiteBalanceAvailable(cap)} deviceDrawn={props.deviceDrawn} storedDevice={cap.whiteBalance === 'device'} />
      </Setting>
      {!device && Math.abs(r.grade) > 0.01 && <p className="pp-desc sc-note">{r.grade > 0 ? 'Warm moods shift every colour slightly toward amber.' : 'Frosty moods shift every colour slightly toward blue.'} Pick Neutral to see the exact colours you chose.</p>}
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ camera & paper

/**
 * The capture (design §10): the look gallery (collapsed: one card with the look, "Change…", New variation and its
 * notes), the type and framing chips, ≤ 4 primary controls, the table, and More (secondary controls, Photographer).
 * Only shipped looks, types and controls show (CAPTURE_CAPS via captureCaps.ts).
 */
function CameraSection(props: { scene: SceneState; changed: boolean; caps: UiCaptureCaps }) {
  const [open, setOpen] = useState(false);
  const f = props.scene.finish;
  const stored = resolveCapture(f);
  const wb = whiteBalanceChoice(stored, props.scene.lighting.rig);
  const { shipped, drawn } = props.caps;
  const L = useMemo(() => cameraLayout(stored, f, shipped, wb, drawn), [stored, f, shipped, wb, drawn]);
  return (
    <Section title={sectionTitle('Camera and table', 'camera', props.changed)} id="scene-camera" level="simple" sectionChanged={props.changed} collapsible className="sc-sec sc-cap" onReset={() => resetScene('camera')} canReset={props.changed} resetHint="Use the style's camera and table again">
      <Setting level="simple">
        <CaptureGallery L={L} caps={props.caps} open={open} setOpen={setOpen} />
      </Setting>
      {!open && <CaptureControls L={L} surface={props.scene.surface} />}
    </Section>
  );
}

const textureWord = (v: number) => (v < 0.75 ? 'smooth' : v <= 1.25 ? 'natural' : 'coarse');
const handlingWord = (v: number) => (v < 0.2 ? 'pristine' : v < 0.6 ? 'handled' : 'well-loved');

function PaperSection(props: { scene: SceneState; def: SceneState; changed: boolean }) {
  const F = props.scene.finish;
  const tex = F.paperTexture ?? 1;
  const hand = F.handling ?? 0;
  const edge = F.edgeOcclusion ?? 1;
  const edgeStyle = props.def.finish.edgeOcclusion ?? 1;
  const fibres = F.edgeFibres ?? 1;
  const fibresStyle = props.def.finish.edgeFibres ?? 1;
  return (
    <Section title={sectionTitle('Paper', 'paper', props.changed)} id="scene-paper" level="simple" sectionChanged={props.changed} collapsible className="sc-sec" onReset={() => resetScene('paper')} canReset={props.changed} resetHint="Use the style's paper look again">
      <Setting level="all" changed={Math.abs(edge - edgeStyle) > 1e-6}>
        <Slider label="Edge shadow" fx="edgeShadow" value={edge} min={0} max={EDGE_SHADOW_MAX} step={EDGE_SHADOW_STEP} ends={['None', 'Deep']} format={edgeShadowText} valueText={(v) => (v < 0.05 ? 'none' : `${edgeShadowWord(v)}, ${v.toFixed(2)} times`)} hint="A soft shadow where one piece lies on another (0 = none, 1 = like real paper)" onChange={(v) => setPaperLook({ edgeOcclusion: v }, 'Edge shadow', 'scene:paper:edge')} />
      </Setting>
      <Setting level="all" changed={Math.abs(fibres - fibresStyle) > 1e-6}>
        <Slider label="Edge fibres" fx="edgeFibres" value={fibres} min={0} max={EDGE_FIBRES_MAX} step={EDGE_FIBRES_STEP} ends={['None', 'Fuzzy']} format={edgeFibresText} valueText={(v) => (v < 0.05 ? 'none' : `${edgeFibresWord(v)}, ${v.toFixed(2)} times`)} hint="Loose paper fibres along cut and torn edges (0 = clean edges, 1 = like real paper)" onChange={(v) => setPaperLook({ edgeFibres: v }, 'Edge fibres', 'scene:paper:fibres')} />
      </Setting>
      <Setting level="more" changed={Math.abs(tex - (props.def.finish.paperTexture ?? 1)) > 1e-6}>
      <Slider label="Paper texture" fx="paperTexture" value={tex} min={0} max={2} step={0.05} ends={['Smooth', 'Coarse']} format={(v) => `${textureWord(v)} ${v.toFixed(2)}×`} hint="How strongly every paper shows its fibres and grain (1 = like the real paper)" onChange={(v) => setPaperLook({ paperTexture: v }, 'Paper texture', 'scene:paper:tex')} />
      </Setting>
      <Setting level="more" changed={Math.abs(hand - (props.def.finish.handling ?? 0)) > 1e-6}>
      <Slider label="Handling marks" fx="handling" value={hand} min={0} max={1} step={0.05} ends={['Pristine', 'Well-loved']} format={(v) => `${handlingWord(v)} ${pct(v)}`} valueText={(v) => `${handlingWord(v)}, ${pct(v)}`} hint="Small dents, smudges and slightly lifted corners, as on a card made by hand" onChange={(v) => setPaperLook({ handling: v }, 'Handling marks', 'scene:paper:hand')} />
      </Setting>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ panel

/**
 * While the Render view is off (the viewport shows the card in plain work light): a slim note at the top of the tab.
 * Every control stays visible and usable; an edit here turns the Render view back on (sceneOps.editScene), except the
 * Paper section, whose texture and handling marks show in the work light too.
 */
function RenderOffNote() {
  return (
    <StickyNote className="sc-render-off" seed="render-off-note">
      <span className="sc-render-off-text">Render view is off: the card shows in plain work light. Exports always use the full render.</span>
      <Button size="sm" onClick={() => setRenderView(true)} title="Show the card with these lights, room, mood and camera again (R)">
        Turn render view on
      </Button>
    </StickyNote>
  );
}

/** The gallery tiles' features: the panel re-checks them while one is still "Preparing…". */
const CAPTURE_MODE_FEATURES: CaptureFeature[] = ['clean', 'camera', 'phone', 'film', 'vhs', 'crt', 'scanner', 'render', 'retro', 'antique'];

export function ScenePanel() {
  // (CP-10) compile the idle capture programs its Camera gallery shows (once per session); made ready behind another tab, it is in no hurry
  const open = useContext(PaneActiveContext);
  useEffect(() => engine.prefetchCapturePrograms(!open), [open]);
  const lighting = useStore((s) => s.project.lighting);
  const finish = useStore((s) => s.project.finish);
  const surface = useStore((s) => s.project.background.surface);
  const styleId = useStore((s) => s.project.styleId);
  const canvas = useStore((s) => s.project.canvas);
  const scene = useMemo<SceneState>(() => ({ lighting, finish, surface }), [lighting, finish, surface]);
  const def = useMemo(() => styleScene(styleId), [styleId]);
  // [RV3] the camera is compared with the style's through isCameraFromStyle (an untouched old card shows no mark)
  const changed = useMemo(() => {
    const ch = new Set(changedSections(scene, def, styleId));
    return Object.fromEntries(SCENE_SECTIONS.map((s) => [s, ch.has(s)])) as Record<SceneSection, boolean>;
  }, [scene, def, styleId]);
  const anyChanged = SCENE_SECTIONS.some((s) => changed[s]);
  const unevenness = useMemo(() => cardUnevenness(lighting, canvas), [lighting, canvas]);
  const [sel, setSel] = useState('key');
  // what the renderer draws: the stored capture, or its nearest shipped look (renderableCapture)
  const stored = resolveCapture(finish);
  const caps = useCaptureCaps(CAPTURE_MODE_FEATURES);
  const view = renderableCapture(stored, caps.shipped);
  const lamp = lampInfo(view);
  const flash = !!captureLighting(view).cameraFlash;
  const styleName = getStyle(styleId).name;
  const renderOn = useStore((s) => s.ui.renderOn);
  return (
    <div
      className="sc"
      onPointerDownCapture={(e) => {
        if ((e.target as Element).matches?.('input[type="range"]')) startInteractive();
      }}
    >
      <div className="sc-head" data-level-chrome="head">
        <h2 className="sc-title">Light, camera, table</h2>
        <Button
          size="sm"
          variant="plain"
          disabled={!anyChanged}
          onClick={() => resetScene('all')}
          title={anyChanged ? `Use the “${styleName}” style's lights, room, mood, camera and paper again (changed: ${SCENE_SECTIONS.filter((s) => changed[s]).map((s) => SECTION_NAME[s].toLowerCase()).join(', ')})` : `Everything follows the “${styleName}” style`}
        >
          ↺ Style's scene
        </Button>
      </div>
      <LevelRoot id="render" sectionOrder={['scene-presets', 'scene-mood', 'scene-camera', 'scene-lights', 'scene-paper', 'scene-room']}>
      {!renderOn && <RenderOffNote />}
      <CandleSetting />
      {/* by how much each changes the picture: the mood and the camera first, then the lights, the paper and the room */}
      <PresetsSection scene={scene} def={def} shipped={caps.shipped} />
      <MoodSection scene={scene} changed={changed.mood} deviceDrawn={deviceWhiteBalanceDrawn(caps)} />
      <CameraSection scene={scene} changed={changed.camera} caps={caps} />
      <LightsSection scene={scene} def={def} changed={changed.lights} sel={sel} setSel={setSel} aspect={canvas.widthPx / canvas.heightPx} lamp={lamp} shipped={caps.shipped} flash={flash} unevenness={unevenness} styleId={styleId} />
      <PaperSection scene={scene} def={def} changed={changed.paper} />
      <RoomSection scene={scene} def={def} changed={changed.room} lamp={lamp} shipped={caps.shipped} />
      </LevelRoot>
    </div>
  );
}
