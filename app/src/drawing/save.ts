/** EXPERIMENT (drawing becomes paper): the card as a .gluesday file (base64), checked by reading it back. */
import { packProject, unpackProject } from '../project/zip';
import type { Project } from '../model/types';

export function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

export async function saveProjectZip(project: Project): Promise<{ base64: string; layersRead: number; warnings: string[] }> {
  const bytes = packProject(project, []);
  const back = unpackProject(bytes);
  return { base64: base64(bytes), layersRead: back.project.layers.length, warnings: back.warnings };
}
