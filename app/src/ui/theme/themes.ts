/**
 * UI themes (the app chrome, not the card). OWNER: UI theme agent.
 *
 * A theme is a set of colour tokens (exported as CSS variables by ThemeProvider), the
 * procedural textures to generate, and the "craft" decisions the kit reads at runtime
 * (which edges panels are cut/torn with, what tape holds them, cut-out letter papers...).
 */
import type { EdgeKind } from '../kit/paperGeometry';
import type { DeskTexKind, PaperTexKind } from './textures';

export type TapeStyle = 'masking' | 'clear' | 'washi' | 'silver' | 'pin' | 'none';

export interface UiTheme {
  id: string;
  name: string;
  description: string;
  dark: boolean;
  colors: {
    bg: string; // app background colour under the desk texture
    desk: string; // average desk colour (viewport fallback)
    panel: string;
    panelAlt: string;
    note: string;
    noteInk: string;
    ink: string;
    inkSoft: string;
    core: string; // paper core revealed at torn edges
    accent: string;
    accentInk: string;
    accent2: string;
    accent2Ink: string;
    gold: string;
    chip: string; // button paper
    chipInk: string;
    input: string;
    line: string;
    menuPaper: string;
    menuInk: string;
    menuLine: string;
    menuMargin: string;
    highlight: string;
    focus: string;
    tape: string;
    tape2: string;
    deskInk: string; // text drawn directly on the desk (status bar etc.)
    /** The two side bars are boards lying ON the work surface: their card colour, the lighter paper core that shows along the inner edge, and the ink for marks drawn straight on a board (focus rings, the fold grip). */
    board: string;
    boardEdge: string;
    boardInk: string;
  };
  /** Paper colours panels are cut from (picked per panel by seed). */
  panelPapers: string[];
  /** Papers + inks for cut-out letters (CutoutTitle), tab flags. */
  letterPapers: { bg: string; ink: string }[];
  letterFonts: string[];
  fonts: { body: string; title: string; mono: string; bodySize: number; titleSize: number };
  textures: { paper: PaperTexKind; chip: PaperTexKind; desk: DeskTexKind };
  edges: {
    /** main edge for panels/dialogs */
    main: EdgeKind;
    /** probability that any given panel side is torn instead */
    tornChance: number;
    amp: number;
    skew: number;
    chipAmp: number;
  };
  tape: TapeStyle;
  /** Shadow under paper sheets (CSS filter value). */
  sheetShadow: string;
  chipShadow: string;
}

/**
 * Shadow of a sheet: its thickness (a hard edge in the paper's shaded colour, 1 px right and 1.5 px down at every size) and the soft
 * shadow it casts. Two filters, as before.
 */
const sheetShadow = (edge: string, cast: string) => `drop-shadow(1px 1.5px 0 ${edge}) drop-shadow(${cast})`;
const CHIP_SHADOW = 'drop-shadow(0 1px 0.6px rgba(20, 10, 0, 0.35)) drop-shadow(0 2px 3px rgba(20, 10, 0, 0.22))';

export const UI_THEMES: UiTheme[] = [
  {
    id: 'kraft',
    name: 'Kraft & Tape',
    description: 'Brown kraft paper panels held on with masking tape, on a walnut workbench.',
    dark: false,
    colors: {
      bg: '#3a2616',
      desk: '#5a3b24',
      panel: '#c9a377',
      panelAlt: '#efe3c8',
      note: '#f9e27d',
      noteInk: '#2a1d12',
      ink: '#24180e',
      inkSoft: '#57412c',
      core: '#ead9b8',
      accent: '#b5302a',
      accentInk: '#fff8ee',
      accent2: '#3d6b45',
      accent2Ink: '#f6f1e2',
      gold: '#c9a23a',
      chip: '#f1e6cc',
      chipInk: '#24180e',
      input: '#fbf7ec',
      line: 'rgba(43, 29, 18, 0.28)',
      menuPaper: '#f8f1dc',
      menuInk: '#24180e',
      menuLine: 'rgba(70, 110, 170, 0.26)',
      menuMargin: 'rgba(200, 60, 60, 0.45)',
      highlight: 'rgba(255, 208, 40, 0.55)',
      focus: '#2a6fd6',
      tape: 'rgba(236, 223, 184, 0.88)',
      tape2: 'rgba(226, 210, 165, 0.9)',
      deskInk: '#f3e6cf',
      board: '#85694f',
      boardEdge: '#ead9b8',
      boardInk: '#fff1cf',
    },
    panelPapers: ['#c9a377', '#c39b6c', '#cfab80'],
    letterPapers: [
      { bg: '#f1e6cc', ink: '#24180e' },
      { bg: '#b5302a', ink: '#fff8ee' },
      { bg: '#3d6b45', ink: '#f6f1e2' },
      { bg: '#f9e27d', ink: '#24180e' },
      { bg: '#1f1a16', ink: '#f6ecd6' },
      { bg: '#ffffff', ink: '#b5302a' },
    ],
    letterFonts: ['Permanent Marker', 'Alfa Slab One', 'Bowlby One SC', 'Rye', 'Anton'],
    fonts: { body: "'Patrick Hand'", title: "'Permanent Marker'", mono: "'Courier Prime'", bodySize: 17, titleSize: 19 },
    textures: { paper: 'kraft', chip: 'cardstock', desk: 'wood' },
    edges: { main: 'cut', tornChance: 0.45, amp: 4, skew: 2.5, chipAmp: 2.2 },
    tape: 'masking',
    sheetShadow: sheetShadow('#8f6f49', '0 5px 7px rgba(20, 10, 0, 0.3)'),
    chipShadow: CHIP_SHADOW,
  },
  {
    id: 'construction',
    name: 'Construction Paper',
    description: 'Bright school-craft construction paper cut with safety scissors, on a green cutting mat.',
    dark: false,
    colors: {
      bg: '#24543f',
      desk: '#2e6b4f',
      panel: '#f6d55c',
      panelAlt: '#fdf8ec',
      note: '#fff59d',
      noteInk: '#1d1a17',
      ink: '#1d1a17',
      inkSoft: '#4b433a',
      core: 'rgba(255, 255, 255, 0.55)',
      accent: '#d7263d',
      accentInk: '#ffffff',
      accent2: '#1b8a7c',
      accent2Ink: '#ffffff',
      gold: '#f5b700',
      chip: '#fffdf6',
      chipInk: '#1d1a17',
      input: '#ffffff',
      line: 'rgba(29, 26, 23, 0.28)',
      menuPaper: '#fffdf4',
      menuInk: '#1d1a17',
      menuLine: 'rgba(60, 120, 200, 0.3)',
      menuMargin: 'rgba(230, 70, 90, 0.5)',
      highlight: 'rgba(255, 112, 166, 0.45)',
      focus: '#3a86ff',
      tape: 'rgba(240, 248, 255, 0.42)',
      tape2: 'rgba(255, 255, 255, 0.55)',
      deskInk: '#eaf6ee',
      board: '#7a63c4',
      boardEdge: '#efe8ff',
      boardInk: '#fffbd2',
    },
    panelPapers: ['#f6d55c', '#8fc1e3', '#f7a8bd', '#b8d98a', '#f9b26b'],
    letterPapers: [
      { bg: '#d7263d', ink: '#ffffff' },
      { bg: '#f6d55c', ink: '#1d1a17' },
      { bg: '#1b8a7c', ink: '#ffffff' },
      { bg: '#3a86ff', ink: '#ffffff' },
      { bg: '#ff70a6', ink: '#1d1a17' },
      { bg: '#f9b26b', ink: '#1d1a17' },
      { bg: '#ffffff', ink: '#d7263d' },
    ],
    letterFonts: ['Luckiest Guy', 'Chewy'],
    fonts: { body: "'Patrick Hand'", title: "'Luckiest Guy'", mono: "'Courier Prime'", bodySize: 17, titleSize: 19 },
    textures: { paper: 'construction', chip: 'construction', desk: 'cutting-mat' },
    edges: { main: 'cut', tornChance: 0.12, amp: 6, skew: 4, chipAmp: 3 },
    tape: 'clear',
    sheetShadow: sheetShadow('#c9bfa4', '0 4px 6px rgba(0, 20, 10, 0.25)'),
    chipShadow: CHIP_SHADOW,
  },
  {
    id: 'newsprint',
    name: 'Newsprint Zine',
    description: 'Black and white newspaper clippings, ransom-note headings, photocopy grit.',
    dark: false,
    colors: {
      bg: '#161616',
      desk: '#1e1e1e',
      panel: '#e8e4d8',
      panelAlt: '#fbfaf6',
      note: '#fff27a',
      noteInk: '#141414',
      ink: '#121212',
      inkSoft: '#474747',
      core: '#f8f6f0',
      accent: '#d0101e',
      accentInk: '#ffffff',
      accent2: '#141414',
      accent2Ink: '#f4f1e8',
      gold: '#ffd400',
      chip: '#fbfaf6',
      chipInk: '#121212',
      input: '#ffffff',
      line: 'rgba(0, 0, 0, 0.3)',
      menuPaper: '#fbfaf6',
      menuInk: '#121212',
      menuLine: 'rgba(0, 0, 0, 0.12)',
      menuMargin: 'rgba(208, 16, 30, 0.5)',
      highlight: 'rgba(255, 228, 0, 0.7)',
      focus: '#d0101e',
      tape: 'rgba(245, 245, 235, 0.38)',
      tape2: 'rgba(255, 255, 250, 0.5)',
      deskInk: '#e8e4d8',
      board: '#2a2a2a',
      boardEdge: '#e4e0d2',
      boardInk: '#f4f1e8',
    },
    panelPapers: ['#e8e4d8', '#e2ded1', '#eeebe3'],
    letterPapers: [
      { bg: '#fbfaf6', ink: '#121212' },
      { bg: '#121212', ink: '#fbfaf6' },
      { bg: '#e8e4d8', ink: '#121212' },
      { bg: '#d0101e', ink: '#ffffff' },
      { bg: '#ffd400', ink: '#121212' },
      { bg: '#fbfaf6', ink: '#d0101e' },
    ],
    letterFonts: ['Abril Fatface', 'Anton', 'Bebas Neue', 'Alfa Slab One', 'Playfair Display', 'Black Ops One', 'Special Elite', 'Ultra', 'Staatliches', 'Courier Prime', 'Bungee', 'Oswald'],
    fonts: { body: "'Courier Prime'", title: "'Anton'", mono: "'Special Elite'", bodySize: 15, titleSize: 19 },
    textures: { paper: 'newsprint', chip: 'notepad', desk: 'toner' },
    edges: { main: 'cut', tornChance: 0.55, amp: 3.5, skew: 3, chipAmp: 2 },
    tape: 'clear',
    sheetShadow: sheetShadow('#b3ad9c', '0 4px 6px rgba(0, 0, 0, 0.4)'),
    chipShadow: 'drop-shadow(0 1px 0.6px rgba(0, 0, 0, 0.45)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.3))',
  },
  {
    id: 'holiday',
    name: 'Holiday Craft',
    description: 'Cream card with decorative deckle-scissor edges, red & green paper, washi tape, on a linen tablecloth.',
    dark: false,
    colors: {
      bg: '#14301f',
      desk: '#1f4430',
      panel: '#f6eedb',
      panelAlt: '#efe1c3',
      note: '#fbe7a1',
      noteInk: '#2a1a12',
      ink: '#2a1a12',
      inkSoft: '#62483a',
      core: '#fffaf0',
      accent: '#b3202a',
      accentInk: '#fff7ea',
      accent2: '#1f6b3a',
      accent2Ink: '#fff7ea',
      gold: '#c9a227',
      chip: '#fbf5e6',
      chipInk: '#2a1a12',
      input: '#fffdf6',
      line: 'rgba(42, 26, 18, 0.26)',
      menuPaper: '#fffaf0',
      menuInk: '#2a1a12',
      menuLine: 'rgba(31, 107, 58, 0.22)',
      menuMargin: 'rgba(179, 32, 42, 0.45)',
      highlight: 'rgba(201, 162, 39, 0.45)',
      focus: '#b3202a',
      tape: 'rgba(196, 44, 52, 0.85)',
      tape2: 'rgba(255, 250, 240, 0.9)',
      deskInk: '#f6eedb',
      board: '#6f222b',
      boardEdge: '#f3e6c9',
      boardInk: '#fff0c8',
    },
    panelPapers: ['#f6eedb', '#f3e8d0', '#f8f1e2'],
    letterPapers: [
      { bg: '#b3202a', ink: '#fff7ea' },
      { bg: '#1f6b3a', ink: '#fff7ea' },
      { bg: '#f6eedb', ink: '#b3202a' },
      { bg: '#c9a227', ink: '#2a1a12' },
      { bg: '#fffaf0', ink: '#1f6b3a' },
    ],
    letterFonts: ['Mountains of Christmas', 'Berkshire Swash', 'DM Serif Display', 'Lobster'],
    fonts: { body: "'Kalam'", title: "'Mountains of Christmas'", mono: "'Courier Prime'", bodySize: 15.5, titleSize: 21 },
    textures: { paper: 'cardstock', chip: 'cardstock', desk: 'linen' },
    edges: { main: 'deckle', tornChance: 0.0, amp: 3, skew: 1.5, chipAmp: 1.8 },
    tape: 'washi',
    sheetShadow: sheetShadow('#c9b995', '0 5px 8px rgba(0, 15, 5, 0.32)'),
    chipShadow: CHIP_SHADOW,
  },
  {
    id: 'midnight',
    name: 'Midnight Felt',
    description: 'Dark navy paper with white-pencil writing and silver tape on blue felt (dark mode).',
    dark: true,
    colors: {
      bg: '#0b1020',
      desk: '#151c30',
      panel: '#26314d',
      panelAlt: '#313d5e',
      note: '#efe3a8',
      noteInk: '#1b1f2b',
      ink: '#eef2fa',
      inkSoft: '#b2bfd8',
      core: '#56658a',
      accent: '#9cc3f0',
      accentInk: '#0f1626',
      accent2: '#e06a74',
      accent2Ink: '#14121a',
      gold: '#d9c27a',
      chip: '#34405f',
      chipInk: '#eef2fa',
      input: '#1a2238',
      line: 'rgba(200, 215, 245, 0.26)',
      menuPaper: '#2a3553',
      menuInk: '#eef2fa',
      menuLine: 'rgba(160, 190, 240, 0.16)',
      menuMargin: 'rgba(224, 106, 116, 0.45)',
      highlight: 'rgba(156, 195, 240, 0.32)',
      focus: '#ffd86b',
      tape: 'rgba(196, 206, 222, 0.82)',
      tape2: 'rgba(230, 236, 246, 0.9)',
      deskInk: '#c8d3ea',
      board: '#0a0f1f',
      boardEdge: '#8d9cc0',
      boardInk: '#ffe08a',
    },
    panelPapers: ['#26314d', '#2a3553', '#232e49'],
    letterPapers: [
      { bg: '#eef2fa', ink: '#1a2238' },
      { bg: '#9cc3f0', ink: '#0f1626' },
      { bg: '#3a4769', ink: '#eef2fa' },
      { bg: '#e06a74', ink: '#14121a' },
      { bg: '#d9c27a', ink: '#14121a' },
    ],
    letterFonts: ['Permanent Marker', 'Bebas Neue', 'Righteous'],
    fonts: { body: "'Patrick Hand'", title: "'Permanent Marker'", mono: "'Courier Prime'", bodySize: 17, titleSize: 19 },
    textures: { paper: 'dark', chip: 'dark', desk: 'felt' },
    edges: { main: 'torn', tornChance: 1, amp: 3.5, skew: 2, chipAmp: 2.2 },
    tape: 'silver',
    sheetShadow: sheetShadow('#6a7aa3', '0 5px 8px rgba(0, 0, 0, 0.5)'),
    chipShadow: 'drop-shadow(0 1px 0.6px rgba(0, 0, 0, 0.6)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.4))',
  },
  {
    id: 'corkboard',
    name: 'Scrapbook Corkboard',
    description: 'Aged cream card and old photo paper pinned to a cork board: sepia ink, burgundy and forest green, push pins.',
    dark: false,
    colors: {
      bg: '#5a3d22',
      desk: '#9a6a3c',
      panel: '#eee2c6',
      panelAlt: '#f6eedb',
      note: '#f1df9c',
      noteInk: '#2e2116',
      ink: '#2e2116',
      inkSoft: '#66503c',
      core: '#fbf6ea',
      accent: '#7d2430',
      accentInk: '#fbf3e6',
      accent2: '#2f5a45',
      accent2Ink: '#f6efde',
      gold: '#b8913a',
      chip: '#f8f1e0',
      chipInk: '#2e2116',
      input: '#fffaf0',
      line: 'rgba(46, 33, 22, 0.26)',
      menuPaper: '#fbf5e6',
      menuInk: '#2e2116',
      menuLine: 'rgba(120, 90, 60, 0.2)',
      menuMargin: 'rgba(125, 36, 48, 0.42)',
      highlight: 'rgba(214, 170, 80, 0.45)',
      focus: '#7d2430',
      tape: 'rgba(234, 222, 192, 0.86)',
      tape2: 'rgba(226, 212, 176, 0.9)',
      deskInk: '#2a1a0e',
      board: '#3f5468',
      boardEdge: '#eadfc3',
      boardInk: '#fff1cf',
    },
    panelPapers: ['#eee2c6', '#ebddbd', '#f1e7cf', '#e6d7b4'],
    letterPapers: [
      { bg: '#f6eedb', ink: '#2e2116' },
      { bg: '#7d2430', ink: '#fbf3e6' },
      { bg: '#2f5a45', ink: '#f6efde' },
      { bg: '#d9c08a', ink: '#2e2116' },
      { bg: '#2e2116', ink: '#f1e4c8' },
      { bg: '#fbf6ea', ink: '#7d2430' },
    ],
    letterFonts: ['DM Serif Display', 'Playfair Display', 'Abril Fatface', 'Rye', 'Special Elite', 'Ultra'],
    fonts: { body: "'Kalam'", title: "'DM Serif Display'", mono: "'Special Elite'", bodySize: 15.5, titleSize: 21 },
    textures: { paper: 'aged', chip: 'aged', desk: 'cork' },
    edges: { main: 'cut', tornChance: 0.3, amp: 3, skew: 2, chipAmp: 1.8 },
    tape: 'pin',
    sheetShadow: sheetShadow('#bfae86', '0 5px 7px rgba(40, 20, 5, 0.32)'),
    chipShadow: 'drop-shadow(0 1px 0.6px rgba(40, 20, 5, 0.38)) drop-shadow(0 2px 3px rgba(40, 20, 5, 0.24))',
  },
];

export function getUiTheme(id: string | null | undefined): UiTheme {
  return UI_THEMES.find((t) => t.id === id) ?? UI_THEMES[0];
}

/** Edge of the inner side of a side board: torn on the looks that tear (newsprint, midnight), otherwise the look's own cut. */
export function boardEdgeKind(t: UiTheme): EdgeKind {
  return t.edges.tornChance >= 0.5 ? 'torn' : t.edges.main;
}
