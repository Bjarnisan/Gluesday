/**
 * Render tab ("Render environment"): where the card is photographed. Sections: Presets, Lights
 * (LightPad + light list + editor + evenness), Room, Mood, Camera (capture mode, vignette, grain,
 * table, photographer) and Paper (texture, handling marks). Every section shows when it differs
 * from the style's scene and can go back to it; "Style's scene" resets everything.
 * Edits go through sceneOps (undo steps / coalescing there). Old cards (no rig) show the values of
 * their classic lamp (resolveRig); the first edit creates the rig in that same undo step.
 */
import { useMemo, useState } from 'react';
import type { FairyPalette, Finish, LightKind, SurfaceKind } from '../../../model/types';
import { useStore } from '../../../state/store';
import { engine } from '../../../engine/Engine';
import { styleScene } from '../../../model/factory';
import { getStyle } from '../../../model/styles';
import { AUTHOR_KEY_AZ, ENVIRONMENTS, GRADE_CHIPS, GRADE_MAX, GRADE_MIN, LIGHT_KINDS, LIGHT_KIND_ORDER, MAX_DIST_MM, MAX_FILLS, MIN_DIST_MM, WB_K_MIN, environmentMeta } from '../../../model/sceneData';
import {
  SCENE_PRESETS,
  SCENE_SECTIONS,
  cardUnevenness,
  presetStatus,
  resolveRig,
  sceneLights,
  sectionEquals,
  unevennessWord,
  wrap360,
  type SceneLightView,
  type SceneSection,
  type SceneState,
} from '../../../model/scene';
import { Button, ChoiceChips, IconButton, Select, Slider, StickyNote, Toggle, type IconName } from '../../kit';
import { NumField, OvrLabel, Section } from '../controls';
import { KelvinSlider, kelvinCss, kelvinText } from './KelvinSlider';
import { LightPad, directionWord, distanceText, lightName } from './LightPad';
import { SceneSwatch } from './SceneSwatch';
import { EnvThumb } from './EnvThumb';
import {
  addLight,
  applyScenePreset,
  duplicate,
  lightKey,
  makeMainLight,
  remove,
  resetScene,
  setCamera,
  setEvenness,
  setKind,
  setLight,
  setMood,
  setPaperLook,
  setRoom,
  setShadowFill,
  toggleLight,
  SECTION_NAME,
} from './sceneOps';
import './scene.css';

/** Tables the card can lie on (moved here from the Style tab). */
export const SURFACES: { value: SurfaceKind; label: string }[] = [
  { value: 'none', label: 'Nothing (just the card)' },
  { value: 'wood', label: 'Wooden table' },
  { value: 'cutting-mat', label: 'Green cutting mat' },
  { value: 'linen', label: 'Linen cloth' },
  { value: 'kraft-desk', label: 'Kraft paper desk' },
  { value: 'felt', label: 'Felt' },
];

/** Low-resolution live preview while a slider or the pad is dragged (full render on release). */
function startInteractive() {
  engine.setInteracting(true);
  const off = () => {
    engine.setInteracting(false);
    window.removeEventListener('pointerup', off);
    window.removeEventListener('pointercancel', off);
  };
  window.addEventListener('pointerup', off);
  window.addEventListener('pointercancel', off);
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const signedPct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;

function sectionTitle(text: string, sec: SceneSection, changed: boolean) {
  return <OvrLabel text={text} overridden={changed} onReset={() => resetScene(sec)} hint={`${text}: changed from the style's scene — click to use the style's again`} />;
}

/** Banner of the Lights / Room sections in Scan mode (the renderer uses the scanner's own lamp and lid). */
function ScanNote() {
  return (
    <StickyNote className="sc-scan-note" seed="scan-note">
      <span>
        <b>Scanner lamp and lid</b> (set by the Scan camera). Your lights and room are kept for Photo and Digital.
      </span>
      <Button size="sm" onClick={() => setCamera({ mode: 'photo' }, 'Camera: Photo')} title="Photograph the card instead of scanning it, so these lights and the room are used">
        Use Photo
      </Button>
    </StickyNote>
  );
}

// ------------------------------------------------------------------------------------------ presets

function PresetsSection(props: { scene: SceneState; def: SceneState }) {
  const status = presetStatus(props.scene, props.def);
  const classic = !props.scene.lighting.rig;
  return (
    <Section title="Presets" id="scene-presets" collapsible className="sc-sec">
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
      {status.id === 'scanner' && props.scene.finish.mode !== 'scan' && (
        <p className="pp-desc sc-note">
          This is the scanner&apos;s lamp and lid; the camera still takes a photo.{' '}
          <Button size="sm" onClick={() => setCamera({ mode: 'scan' }, 'Camera: Scanned')} title="Camera ▸ Scanned: a real flatbed scan (even, slight blur and dust, no vignette)">
            Also scan the card
          </Button>
        </p>
      )}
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

function LightRow(props: { l: SceneLightView; selected: boolean; onSelect: () => void; disabled?: boolean }) {
  const { l } = props;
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
        <span className="lp-name-text">{lightName(l)}</span>
        <span className="sc-light-sub">{sub}</span>
      </span>
      <span className="sc-light-k">{Math.round(l.kelvin / 50) * 50} K</span>
      {l.main ? (
        <span className="sc-light-main">main</span>
      ) : (
        <span onClick={(e) => e.stopPropagation()}>
          <IconButton size="sm" variant="plain" icon={l.on ? 'eye' : 'eye-off'} label={l.on ? `Switch the ${lightName(l).toLowerCase()} off` : `Switch the ${lightName(l).toLowerCase()} on`} active={!l.on} disabled={props.disabled} onClick={() => toggleLight(l.id)} />
        </span>
      )}
    </div>
  );
}

const distT = (mm: number) => Math.log(mm / MIN_DIST_MM) / Math.log(MAX_DIST_MM / MIN_DIST_MM);
const tDist = (t: number) => MIN_DIST_MM * Math.pow(MAX_DIST_MM / MIN_DIST_MM, t);

function LightEditor(props: { l: SceneLightView; lights: SceneLightView[] }) {
  const { l } = props;
  const far = l.distanceMm >= 1e6;
  const shadowOwner = props.lights.find((x) => !x.main && x.id !== l.id && x.shadows);
  const canShadow = LIGHT_KINDS[l.kind].canShadow;
  const k = (f: string) => lightKey(l.id, f);
  return (
    <div className="sc-editor">
      <div className="pp-sub">
        {lightName(l)} {l.main ? '(main light)' : ''}
      </div>
      <div className="sc-kinds" role="radiogroup" aria-label="Kind of light">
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
      <KelvinSlider label="Colour" hint="Colour temperature of this light, in kelvin" kelvin={l.kelvin} onChange={(v) => setLight(l.id, { kelvin: v }, 'Light colour', k('kelvin'))} />
      <Slider
        label="Strength"
        value={l.intensity}
        min={l.main ? 0.2 : 0}
        max={l.main ? 2 : 1}
        step={0.01}
        ends={l.main ? ['Gentle', 'Strong shadows'] : ['Faint', 'Like the main light']}
        format={l.main ? (v) => `${v.toFixed(2)}×` : pct}
        onChange={(v) => setLight(l.id, { intensity: v }, 'Light strength', k('int'))}
      />
      <Slider label="Softness" value={l.softness} min={0} max={1} step={0.01} ends={['Hard, crisp', 'Soft, like a window']} format={pct} onChange={(v) => setLight(l.id, { softness: v }, 'Light softness', k('soft'))} />
      <Slider
        label="Distance"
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
        onChange={(v) => setLight(l.id, { distanceMm: v ? 1e9 : LIGHT_KINDS[l.kind].distanceMm >= 1e6 ? 2500 : LIGHT_KINDS[l.kind].distanceMm }, v ? 'Light far away' : 'Light nearer')}
      />
      {!l.main && (
        <>
          <Toggle label="On" checked={l.on} onChange={() => toggleLight(l.id)} />
          <Toggle
            label="Casts a second shadow"
            checked={l.shadows}
            disabled={!canShadow || (!l.shadows && !!shadowOwner)}
            hint={
              !canShadow
                ? 'Tree lights are too small and many to cast a clear shadow'
                : shadowOwner && !l.shadows
                  ? `Only one extra light casts a shadow: the ${lightName(shadowOwner).toLowerCase()} has it (untick it there first)`
                  : 'A second, fainter shadow from this light (costs a little speed)'
            }
            onChange={(v) => setShadowFill(l.id, v)}
          />
        </>
      )}
    </div>
  );
}

function LightsSection(props: { scene: SceneState; changed: boolean; sel: string; setSel: (id: string) => void; aspect: number; scanned: boolean; unevenness: number }) {
  const L = props.scene.lighting;
  const lights = sceneLights(L);
  const r = resolveRig(L);
  const l = lights.find((x) => x.id === props.sel) ?? lights[0];
  const full = lights.length >= 1 + MAX_FILLS;
  const word = unevennessWord(props.unevenness);
  const far = l.distanceMm >= 1e6;
  const move = (patch: Parameters<typeof setLight>[1], f: string) => setLight(l.id, patch, 'Move light', lightKey(l.id, f));
  return (
    <Section
      title={sectionTitle('Lights', 'lights', props.changed)}
      id="scene-lights"
      collapsible
      className="sc-sec"
      onReset={() => resetScene('lights')}
      canReset={props.changed}
      resetHint="Use the style's lights again"
    >
      {props.scanned && <ScanNote />}
      <fieldset className="sc-fieldset" disabled={props.scanned}>
        <div className="sc-light-top">
          <LightPad lights={lights} selected={l.id} onSelect={props.setSel} aspect={props.aspect} disabled={props.scanned} />
          <div className="sc-pad-side">
            <div className="sc-pad-name">{lightName(l)}</div>
            <div className="sc-pad-role">{l.main ? 'main light, casts the shadows' : 'extra light'}</div>
            <NumField label="Direction" value={Math.round(l.azimuthDeg)} step={5} min={-720} max={720} digits={0} suffix="°" hint="0° = from the right, 90° = from the top" onChange={(v) => move({ azimuthDeg: wrap360(v) }, 'pos')} />
            <NumField label="Height" value={Math.round(l.elevationDeg)} step={5} min={5} max={90} digits={0} suffix="°" hint="5° = low, long shadows; 90° = straight overhead" onChange={(v) => move({ elevationDeg: v }, 'el')} />
            {far ? (
              <div className="sc-pad-far">Distance: far</div>
            ) : (
              <NumField label="Distance" value={l.distanceMm / 1000} step={0.1} min={MIN_DIST_MM / 1000} max={MAX_DIST_MM / 1000} digits={2} suffix="m" onChange={(v) => move({ distanceMm: v * 1000 }, 'dist')} />
            )}
          </div>
        </div>
        <p className="pp-desc sc-uneven" data-level={word}>
          {L.rig ? `Across the card: ±${(props.unevenness * 100).toFixed(1)} % (${word})` : 'Classic lamp: perfectly even across the card'}
        </p>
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
            <LightRow key={x.id} l={x} selected={x.id === l.id} onSelect={() => props.setSel(x.id)} disabled={props.scanned} />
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
        <LightEditor l={l} lights={lights} />
        <Slider
          label="Evenness"
          value={r.unevenness}
          min={0}
          max={1}
          step={0.01}
          ends={['Even', 'Natural']}
          format={pct}
          hint="How much the light may drift across the card (close lamps light one side more, like a real photo). Even = perfectly flat."
          onChange={setEvenness}
        />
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

function RoomSection(props: { scene: SceneState; changed: boolean; scanned: boolean }) {
  const L = props.scene.lighting;
  const r = resolveRig(L);
  const env = environmentMeta(r.environmentId);
  const follow = r.envRotationDeg === null;
  return (
    <Section title={sectionTitle('Room', 'room', props.changed)} id="scene-room" collapsible className="sc-sec" onReset={() => resetScene('room')} canReset={props.changed} resetHint="Use the style's room again">
      {props.scanned && <ScanNote />}
      <fieldset className="sc-fieldset" disabled={props.scanned}>
        <p className="pp-desc">The room around the card: it tints the shadows and is what foil, glitter and glossy paper reflect.</p>
        <div className="sc-envs" role="radiogroup" aria-label="Room">
          {ENVIRONMENTS.map((e) => (
            <Button key={e.id} className="sc-env" active={e.id === r.environmentId} title={`${e.name}: ${e.description}`} seed={e.id} onClick={() => e.id !== r.environmentId && setRoom({ environmentId: e.id }, `Room: ${e.name}`)}>
              <EnvThumb id={e.id} />
              <span className="sc-env-name">{e.name}</span>
            </Button>
          ))}
        </div>
        <Slider label="Room light" value={L.ambient} min={0} max={1} step={0.01} ends={['Deep shadows', 'Light shadows']} format={pct} hint="Light bouncing around the room" onChange={(v) => setRoom({ ambient: v }, 'Room light', 'scene:room:amb')} />
        <Slider label="Reflections" value={r.reflection} min={0} max={1.5} step={0.01} ends={['Matte', 'Mirror-like']} format={(v) => (Math.abs(v - 1) < 0.005 ? 'natural' : pct(v))} hint="How strongly shiny papers (foil, glitter, gloss) mirror the room" onChange={(v) => setRoom({ reflection: v }, 'Reflections', 'scene:room:refl')} />
        <Toggle label="Room turns with the main light" checked={follow} hint="Keeps the room's bright side behind the main light" onChange={(v) => setRoom({ envRotationDeg: v ? null : wrap360(L.azimuthDeg - AUTHOR_KEY_AZ) }, v ? 'Room follows light' : 'Room fixed')} />
        {!follow && <Slider label="Room rotation" value={r.envRotationDeg ?? 0} min={0} max={359} step={1} format={(v) => `${Math.round(v)}°`} onChange={(v) => setRoom({ envRotationDeg: v }, 'Room rotation', 'scene:room:rot')} />}
        {env.hasFairy && (
          <>
            <Slider label="Tree lights in the room" value={r.fairyLights} min={0} max={1.5} step={0.01} ends={['Off', 'Bright']} format={pct} onChange={(v) => setRoom({ fairyLights: v }, 'Tree lights', 'scene:room:fairy')} />
            <ChoiceChips<FairyPalette> value={r.fairyPalette} columns={3} options={PALETTES} onChange={(v) => setRoom({ fairyPalette: v }, 'Tree light colours')} />
          </>
        )}
        {props.scene.finish.mode === 'photo' && (
          <Toggle label="Photographer in the room" checked={r.photographer} hint="The person taking the photo shades the near edge of the card a little and shows in foil and glossy paper (Photo camera)" onChange={(v) => setRoom({ photographer: v }, v ? 'Photographer in' : 'Photographer out')} />
        )}
      </fieldset>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ mood

function MoodSection(props: { scene: SceneState; changed: boolean }) {
  const r = resolveRig(props.scene.lighting);
  // the preset's own mood when it is none of the chips (Fireside +60 %, Daylight +10 %, ...): a chip
  // of its own, so the section never looks unset right after picking a preset (critic light-L8)
  const pre = SCENE_PRESETS.find((p) => p.id === props.scene.lighting.rig?.presetId);
  const preGrade = pre?.lighting.rig?.grade;
  const chips: { label: string; grade: number }[] = GRADE_CHIPS.map((c) => ({ label: c.label, grade: c.grade }));
  if (pre && preGrade !== undefined && !chips.some((c) => Math.abs(c.grade - preGrade) < 0.02)) chips.push({ label: `${pre.name} mood`, grade: preGrade });
  const chip = chips.find((c) => Math.abs(c.grade - r.grade) < 0.02)?.label ?? '';
  return (
    <Section title={sectionTitle('Mood', 'mood', props.changed)} id="scene-mood" collapsible className="sc-sec" onReset={() => resetScene('mood')} canReset={props.changed} resetHint="Use the style's mood again">
      <ChoiceChips<string> value={chip} columns={2} options={chips.map((c) => ({ value: c.label, label: c.label, hint: `Colour grade ${signedPct(c.grade)}` }))} onChange={(v) => {
        const c = chips.find((x) => x.label === v);
        if (c) setMood({ grade: c.grade }, `Mood: ${c.label}`);
      }} />
      <div className="sc-grad">
        <Slider label="Warmth" value={r.grade} min={GRADE_MIN} max={GRADE_MAX} step={0.01} ends={['Frosty blue', 'Candle warm']} format={signedPct} valueText={(v) => `${signedPct(v)} warmth`} onChange={(v) => setMood({ grade: v }, 'Warmth', 'scene:mood:grade')} />
      </div>
      <Slider label="Exposure" value={r.exposureEv} min={-1} max={1} step={0.05} ends={['Darker', 'Brighter']} format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} EV`} onChange={(v) => setMood({ exposureEv: v }, 'Exposure', 'scene:mood:ev')} />
      <Toggle label="Keep white paper white (auto white balance)" checked={r.autoWhiteBalance} hint="Off: the camera keeps a fixed white balance, so warm lamps look warmer and daylight bluer" onChange={(v) => setMood({ autoWhiteBalance: v }, v ? 'Auto white balance' : 'Fixed white balance')} />
      {!r.autoWhiteBalance && <KelvinSlider label="Camera white balance" kelvin={r.whiteBalanceK} min={WB_K_MIN} onChange={(v) => setMood({ whiteBalanceK: v }, 'White balance', 'scene:mood:wb')} />}
      {Math.abs(r.grade) > 0.01 && <p className="pp-desc sc-note">{r.grade > 0 ? 'Warm moods shift every colour slightly toward amber.' : 'Frosty moods shift every colour slightly toward blue.'} Pick Neutral to see the exact colours you chose.</p>}
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ camera & paper

function CameraSection(props: { scene: SceneState; changed: boolean }) {
  const F = props.scene.finish;
  return (
    <Section title={sectionTitle('Camera', 'camera', props.changed)} id="scene-camera" collapsible className="sc-sec" onReset={() => resetScene('camera')} canReset={props.changed} resetHint="Use the style's camera and table again">
      <ChoiceChips<Finish['mode']>
        value={F.mode}
        columns={3}
        options={[
          { value: 'photo', label: 'Photo', hint: 'A photo of the card in the room: your lights, lens falloff, grain' },
          { value: 'scan', label: 'Scanned', hint: 'Flatbed scanner: its own even lamp and dark lid, slight blur and dust' },
          { value: 'clean', label: 'Digital', hint: 'Clean render: your lights, no camera look' },
        ]}
        onChange={(v) => setCamera({ mode: v }, `Camera: ${v === 'photo' ? 'Photo' : v === 'scan' ? 'Scanned' : 'Digital'}`)}
      />
      <Slider label="Vignette" value={F.vignette} min={0} max={1} step={0.01} format={pct} hint="Darker corners, as from a real lens" onChange={(v) => setCamera({ vignette: v }, 'Vignette', 'scene:camera:vig')} />
      <Slider label="Grain" value={F.grain} min={0} max={1} step={0.01} format={pct} hint="Film / sensor grain" onChange={(v) => setCamera({ grain: v }, 'Grain', 'scene:camera:grain')} />
      <Toggle label="Show the table around the card" checked={F.showSurface} onChange={(v) => setCamera({ showSurface: v }, v ? 'Show table' : 'Hide table')} />
      <Select<SurfaceKind> label="Lying on" value={props.scene.surface} options={SURFACES} hint="The table shown around the card (Show the table)" onChange={(v) => setCamera({ surface: v }, 'Table surface')} />
    </Section>
  );
}

const textureWord = (v: number) => (v < 0.75 ? 'smooth' : v <= 1.25 ? 'natural' : 'coarse');
const handlingWord = (v: number) => (v < 0.2 ? 'pristine' : v < 0.6 ? 'handled' : 'well-loved');

function PaperSection(props: { scene: SceneState; changed: boolean }) {
  const F = props.scene.finish;
  const tex = F.paperTexture ?? 1;
  const hand = F.handling ?? 0;
  return (
    <Section title={sectionTitle('Paper', 'paper', props.changed)} id="scene-paper" collapsible className="sc-sec" onReset={() => resetScene('paper')} canReset={props.changed} resetHint="Use the style's paper look again">
      <Slider label="Paper texture" value={tex} min={0} max={2} step={0.05} ends={['Smooth', 'Coarse']} format={(v) => `${textureWord(v)} ${v.toFixed(2)}×`} hint="How strongly every paper shows its fibres and grain (1 = like the real paper)" onChange={(v) => setPaperLook({ paperTexture: v }, 'Paper texture', 'scene:paper:tex')} />
      <Slider label="Handling marks" value={hand} min={0} max={1} step={0.05} ends={['Pristine', 'Well-loved']} format={(v) => `${handlingWord(v)} ${pct(v)}`} hint="Small dents, smudges and slightly lifted corners, as on a card made by hand" onChange={(v) => setPaperLook({ handling: v }, 'Handling marks', 'scene:paper:hand')} />
    </Section>
  );
}

// ------------------------------------------------------------------------------------------ panel

export function ScenePanel() {
  const lighting = useStore((s) => s.project.lighting);
  const finish = useStore((s) => s.project.finish);
  const surface = useStore((s) => s.project.background.surface);
  const styleId = useStore((s) => s.project.styleId);
  const canvas = useStore((s) => s.project.canvas);
  const scene = useMemo<SceneState>(() => ({ lighting, finish, surface }), [lighting, finish, surface]);
  const def = useMemo(() => styleScene(styleId), [styleId]);
  const changed = useMemo(() => Object.fromEntries(SCENE_SECTIONS.map((s) => [s, !sectionEquals(scene, def, s)])) as Record<SceneSection, boolean>, [scene, def]);
  const anyChanged = SCENE_SECTIONS.some((s) => changed[s]);
  const unevenness = useMemo(() => cardUnevenness(lighting, canvas), [lighting, canvas]);
  const [sel, setSel] = useState('key');
  const scanned = finish.mode === 'scan';
  const styleName = getStyle(styleId).name;
  return (
    <div
      className="sc"
      onPointerDownCapture={(e) => {
        if ((e.target as Element).matches?.('input[type="range"]')) startInteractive();
      }}
    >
      <div className="sc-head">
        <h2 className="sc-title">Render environment</h2>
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
      <PresetsSection scene={scene} def={def} />
      <LightsSection scene={scene} changed={changed.lights} sel={sel} setSel={setSel} aspect={canvas.widthPx / canvas.heightPx} scanned={scanned} unevenness={unevenness} />
      <RoomSection scene={scene} changed={changed.room} scanned={scanned} />
      <MoodSection scene={scene} changed={changed.mood} />
      <CameraSection scene={scene} changed={changed.camera} />
      <PaperSection scene={scene} changed={changed.paper} />
    </div>
  );
}
