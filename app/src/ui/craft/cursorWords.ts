/**
 * The pointer kinds, how plain CSS cursor words map to them, and the Vite plugin that does the mapping (SKL-61, SKL-62).
 * Part of the one cursor module (cursors.ts). It imports nothing, because vite.config.ts loads it too.
 */
export const CURSOR_KINDS = [
  'arrow', 'hand', 'grab', 'grabbing', 'move', 'text', 'crosshair',
  'ns-resize', 'ew-resize', 'nesw-resize', 'nwse-resize', 'row-resize', 'col-resize',
  'rotate', 'help', 'zoom-in', 'not-allowed', 'progress', 'cell',
  'scissors', 'knife', 'tape', 'shape', 'glue', 'glitter', 'eraser', 'eyedropper',
] as const;
export type CursorKind = (typeof CURSOR_KINDS)[number];

/** CSS cursor words -> the drawing used for them. Words left out keep the system pointer. */
export const KIND_OF_KEYWORD: Readonly<Record<string, CursorKind>> = {
  default: 'arrow', pointer: 'hand', grab: 'grab', grabbing: 'grabbing', move: 'move', 'all-scroll': 'move', text: 'text', crosshair: 'crosshair', cell: 'cell',
  'ns-resize': 'ns-resize', 'n-resize': 'ns-resize', 's-resize': 'ns-resize', 'ew-resize': 'ew-resize', 'e-resize': 'ew-resize', 'w-resize': 'ew-resize',
  'nesw-resize': 'nesw-resize', 'ne-resize': 'nesw-resize', 'sw-resize': 'nesw-resize', 'nwse-resize': 'nwse-resize', 'nw-resize': 'nwse-resize', 'se-resize': 'nwse-resize',
  'row-resize': 'row-resize', 'col-resize': 'col-resize', help: 'help', 'zoom-in': 'zoom-in', 'not-allowed': 'not-allowed', 'no-drop': 'not-allowed', progress: 'progress', wait: 'progress',
};

/** The system pointer behind each drawing. */
export const FALLBACK_OF_KIND: Readonly<Record<CursorKind, string>> = {
  arrow: 'default', hand: 'pointer', grab: 'grab', grabbing: 'grabbing', move: 'move', text: 'text', crosshair: 'crosshair',
  'ns-resize': 'ns-resize', 'ew-resize': 'ew-resize', 'nesw-resize': 'nesw-resize', 'nwse-resize': 'nwse-resize', 'row-resize': 'row-resize', 'col-resize': 'col-resize',
  rotate: 'grab', help: 'help', 'zoom-in': 'zoom-in', 'not-allowed': 'not-allowed', progress: 'progress', cell: 'cell',
  scissors: 'crosshair', knife: 'crosshair', tape: 'crosshair', shape: 'crosshair', glue: 'crosshair', glitter: 'crosshair', eraser: 'crosshair', eyedropper: 'crosshair',
};

export const cursorVarName = (kind: CursorKind): `--craft-cursor-${string}` => `--craft-cursor-${kind}`;

/** What to write instead of a literal cursor in an inline style: a CSS cursor word, or one of our own kinds ('scissors'). */
export function cursorVar(word: string): string {
  const kind = KIND_OF_KEYWORD[word] ?? CURSOR_KINDS.find((k) => k === word);
  return kind ? `var(${cursorVarName(kind)}, ${KIND_OF_KEYWORD[word] ? word : FALLBACK_OF_KIND[kind]})` : word;
}

// ---------------------------------------------------------------------------
// The Vite plugin
// ---------------------------------------------------------------------------

/** Style sheets whose cursors this module owns: all of the app's own, except the crash page (it must work with nothing else running). */
export const isOwnedCss = (id: string): boolean => /\.css($|\?)/.test(id) && !/[?&](raw|url)\b/.test(id) && !id.includes('/node_modules/') && !/\/crashScreen\.css/.test(id);

/** `cursor: pointer` -> `cursor: var(--craft-cursor-hand, pointer)`. Left alone: none, inherit, auto, images, words with no drawing. */
export function routeCursors(css: string): string {
  return css.replace(/(^|[;{\s/])(cursor\s*:\s*)([a-z-]+)(?=\s*(?:!important\s*)?[;}])/g, (_, before: string, prop: string, word: string) => `${before}${prop}${cursorVar(word)}`);
}

/** The files on disk stay plain CSS and new ones are covered by themselves; with the property unset the plain word is what the browser uses. */
export function craftCursorCss() {
  return {
    name: 'gluesday-craft-cursors',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!isOwnedCss(id)) return null;
      const out = routeCursors(code);
      return out === code ? null : { code: out, map: null };
    },
  };
}
