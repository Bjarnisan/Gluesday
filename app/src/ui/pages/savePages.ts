/**
 * "Save every page": one zip with a PNG per page and the open spread (the two inside pages together). Rendered on an
 * engine of its own, so the card on screen is not touched and nothing has to be turned.
 */
import { zipSync } from 'fflate';
import { Engine } from '../../engine/Engine';
import { captureFor, resolveCapture, withCapture } from '../../model/capture';
import { PAGE_IDS, pageLabel, pageProject, SHEET } from '../../model/pages';
import type { Project } from '../../model/types';
import { log } from '../../diag/log';
import { sanitizeProjectName } from '../../project/zip';
import { useStore } from '../../state/store';

/** The card alone, flat to its edges: what the two halves of the spread are made of. */
function flat(p: Project): Project {
  const bare = { ...p.finish, showSurface: false };
  return { ...p, finish: withCapture(bare, captureFor('clean', { clean: { vignette: 0, grain: 0 }, seed: resolveCapture(bare).seed })) };
}

const fileName = (s: string) => s.toLowerCase().replace(/ /g, '-');

/** The files of the zip, in order. */
export async function renderPages(project: Project, onStage: (text: string) => void = () => {}): Promise<Record<string, Uint8Array>> {
  const opening = project.opening!;
  const eng = new Engine({ viewport: false });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  eng.attach(canvas);
  const render = async (p: Project): Promise<Blob> => {
    eng.setProject(p);
    const png = await eng.exportPng(1);
    eng.releaseGpu();
    return png;
  };
  const files: Record<string, Uint8Array> = {};
  const add = async (name: string, png: Blob) => void (files[name] = new Uint8Array(await png.arrayBuffer()));
  try {
    for (const [i, page] of PAGE_IDS.entries()) {
      onStage(`Page ${i + 1} of ${PAGE_IDS.length}…`);
      await add(`${i + 1}-${fileName(pageLabel(page, opening.fold))}.png`, await render(pageProject(project, page)));
    }
    onStage('The open card…');
    const halves: ImageBitmap[] = [];
    for (const page of SHEET[opening.fold].inside) halves.push(await createImageBitmap(await render(flat(pageProject(project, page)))));
    const [a, b] = halves;
    const side = opening.fold === 'side';
    const c = new OffscreenCanvas(side ? a.width + b.width : a.width, side ? a.height : a.height + b.height);
    const g = c.getContext('2d')!;
    g.drawImage(a, 0, 0);
    g.drawImage(b, side ? a.width : 0, side ? 0 : a.height);
    // the fold: a soft valley, darkest in the crease
    const w = Math.max(2, Math.round((side ? a.width : a.height) * 0.012));
    const at = side ? a.width : a.height;
    const shade = side ? g.createLinearGradient(at - w, 0, at + w, 0) : g.createLinearGradient(0, at - w, 0, at + w);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0.16)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shade;
    g.fillRect(side ? at - w : 0, side ? 0 : at - w, side ? 2 * w : c.width, side ? c.height : 2 * w);
    halves.forEach((h) => h.close());
    await add('5-open.png', await c.convertToBlob({ type: 'image/png' }));
  } finally {
    eng.detach();
    eng.builder.prune(new Set());
  }
  return files;
}

export async function savePages(): Promise<void> {
  const st = useStore.getState();
  const project = st.project;
  if (!project.opening) return;
  const say = (status: string) => useStore.getState().setUi({ status });
  try {
    const files = await renderPages(project, say);
    const name = `${sanitizeProjectName(st.savedName ?? project.name) || 'card'} - pages.zip`;
    // (the pictures are compressed already)
    const url = URL.createObjectURL(new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    say(`Saved ${name} to your downloads`);
  } catch (e) {
    log.error('export', `saving the pages failed: ${e instanceof Error ? e.message : String(e)}`);
    say('The pages could not be saved. See the log.');
  }
}
