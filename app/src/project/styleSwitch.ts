/**
 * The one way to switch the project style (style panel, Style menu, status bar chip...).
 * One undoable step: styleId + the style's card / render environment. Layers keep their own
 * overrides; everything else follows the new style automatically, and lettering that still uses the
 * old style's font / palette follows too (project/styleFollow.ts watches the styleId change and
 * patches it into the same undo step). The render environment (Render tab) follows section by
 * section (model/factory applyStyle -> model/scene restyleScene): what still equals the old style's
 * scene follows, a scene picked or edited by hand is kept.
 */
import type { Draft } from 'immer';
import type { Background } from '../model/types';
import { allLayers, openPage, PAGE_IDS, pageContent, type PageContent, type PageId } from '../model/pages';
import { useStore } from '../state/store';
import { applyStyle, printableCardPaper, projectScene, styleScene } from '../model/factory';
import { getStyle } from '../model/styles';
import { changedSections, getPreset, isScenePresetId, type SceneSection } from '../model/scene';
import { GRADE_CHIPS } from '../model/sceneData';

const SECTION_WORD: Record<SceneSection, string> = { lights: 'lights', room: 'room', mood: 'mood', camera: 'camera', paper: 'paper look' };

/** "lights, room and camera" */
function listWords(words: string[]): string {
  return words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export function applyProjectStyle(id: string): boolean {
  const s = useStore.getState();
  const cur = s.project;
  const style = getStyle(id);
  if (cur.styleId === style.id) {
    s.setUi({ status: `Already using the “${style.name}” style` });
    return false;
  }
  const next = applyStyle(cur, style.id);
  // a card that opens: the style is the card's, so every face takes its colour (the paper is one sheet already)
  const parked: Partial<Record<PageId, PageContent>> = {};
  if (cur.opening) {
    for (const id of PAGE_IDS) {
      if (id === openPage(cur)) continue;
      const c = pageContent(cur, id);
      parked[id] = { ...c, face: { ...c.face, color: next.background.color } };
    }
  }
  // one sheet for every page: a picture on a parked page needs printable card as much as one on the open page
  if (Object.values(parked).some((c) => c.face.imageAssetId)) next.background.paper = printableCardPaper(next.background.paper);
  s.updateProject(
    (d) => {
      if (d.opening) d.opening.parked = parked as Draft<typeof parked>;
      d.styleId = next.styleId;
      d.background = next.background as Draft<Background>;
      d.lighting = next.lighting;
      d.finish = next.finish;
    },
    { label: `Style: ${style.name}` },
  );
  const overridden = allLayers(cur).filter((l) => Object.values(l.look).some((sec) => sec && Object.keys(sec).length)).length;
  // sections of the render environment set by hand (they stay). Old cards without a rig: their
  // lamp counts only when it was edited (an untouched one follows the style), and their paper look
  // (no handling marks) is not worth a mention.
  const classic = !cur.lighting.rig;
  const kept = changedSections(projectScene(cur), styleScene(cur.styleId), cur.styleId).filter((sec) => {
    if (classic && (sec === 'lights' || sec === 'room' || sec === 'mood')) return next.lighting.rig === undefined;
    return !(classic && sec === 'paper');
  });
  const presetId = cur.lighting.rig?.presetId;
  const keptLights = kept.some((k) => k === 'lights' || k === 'room' || k === 'mood');
  // name what was kept: the preset when its lights and room were kept (that is the preset), else the
  // mood chip when only the mood was kept; nothing when the kept sections are not one named thing
  const keptBoth = kept.includes('lights') && kept.includes('room');
  const moodOnly = kept.includes('mood') && !kept.includes('lights') && !kept.includes('room');
  const chip = moodOnly && cur.lighting.rig ? GRADE_CHIPS.find((c) => Math.abs(c.grade - cur.lighting.rig!.grade) < 0.02)?.label : undefined;
  const sceneName = classic
    ? ''
    : keptBoth && presetId && isScenePresetId(presetId)
      ? ` (“${getPreset(presetId).name}”)`
      : chip
        ? ` (“${chip}”)`
        : '';
  const words = classic ? [...(keptLights ? ['lamp'] : []), ...kept.filter((k) => k === 'camera').map((k) => SECTION_WORD[k])] : kept.map((k) => SECTION_WORD[k]);
  const sceneNote = words.length ? ` — your own ${listWords(words)}${sceneName} kept (Render tab ▸ Style's scene to use the style's)` : '';
  // the card-wide piece defaults are the owner's own choices: they stay across a style switch
  const pd = cur.pieceDefaults;
  const defaultWords = [...(pd?.skill !== undefined ? ['skill'] : []), ...(pd?.glueType !== undefined ? ['attachment'] : [])];
  const defaultsNote = defaultWords.length ? ` — your own default ${listWords(defaultWords)} kept` : '';
  s.setUi({
    status: `Style “${style.name}” applied${overridden ? ` — ${overridden} piece${overridden > 1 ? 's' : ''} you changed by hand keep${overridden > 1 ? '' : 's'} those changes` : ''}${defaultsNote}${sceneNote} (Ctrl+Z to go back)`,
  });
  return true;
}
