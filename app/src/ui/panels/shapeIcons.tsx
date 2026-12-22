/**
 * Little silhouettes of the paper shapes (24x24 viewBox) for the shape flyout, shape properties and
 * the shape-drag preview in the viewport. OWNER: panels/viewport agent.
 */
import type { MotifKind, ShapeKind } from '../../model/types';
import { MOTIFS } from '../../model/occasions';

export interface ShapeIconDef {
  d: string;
  /** Draw as a thick stroke instead of a fill. */
  stroke?: number;
}

/** A motif outline (100 box, M L C Q Z: coordinate pairs only) scaled into the icons' 24 box. */
const motifIcon = (k: MotifKind): ShapeIconDef => ({ d: MOTIFS[k].d.replace(/-?[\d.]+/g, (n) => String(Math.round(Number(n) * 24) / 100)) });

const MOTIF_NAMES: Record<MotifKind, string> = {
  balloon: 'Balloon', cake: 'Cake', flower: 'Flower', leaf: 'Leaf', egg: 'Egg', rabbit: 'Rabbit', pumpkin: 'Pumpkin', bat: 'Bat',
  sun: 'Sun', cloud: 'Cloud', house: 'House', bird: 'Bird', boat: 'Boat', 'star-hole': 'Star ring', crescent: 'Crescent',
  lantern: 'Lantern', present: 'Parcel', diya: 'Oil lamp', mortarboard: 'Grad cap', dreidel: 'Dreidel', hanukkiah: 'Hanukkiah',
};
const MOTIF_KINDS = Object.keys(MOTIF_NAMES) as MotifKind[];

export const SHAPE_ICONS: Record<ShapeKind, ShapeIconDef> = {
  ...(Object.fromEntries(MOTIF_KINDS.map((k) => [k, motifIcon(k)])) as Record<MotifKind, ShapeIconDef>),
  rect: { d: 'M3 5H21V19H3Z' },
  circle: { d: 'M12 3A9 9 0 1 0 12.001 3Z' },
  star: { d: 'M12 2.5L14.35 9.26L21.51 9.41L15.8 13.74L17.88 20.59L12 16.5L6.12 20.59L8.2 13.74L2.49 9.41L9.65 9.26Z' },
  heart: { d: 'M12 21C5 15.5 2 12 2 8.2C2 5.3 4.3 3 7.1 3C9 3 10.9 4.1 12 5.9C13.1 4.1 15 3 16.9 3C19.7 3 22 5.3 22 8.2C22 12 19 15.5 12 21Z' },
  tree: { d: 'M12 2L17 8H14.5L19 13.5H16L21 19H13.5V22H10.5V19H3L8 13.5H5L9.5 8H7Z' },
  snowflake: {
    d: 'M12 2V22M3.34 7L20.66 17M3.34 17L20.66 7M9.6 3.6L12 6L14.4 3.6M9.6 20.4L12 18L14.4 20.4M3.6 10.4L6.8 11.1L5.9 7.9M20.4 13.6L17.2 12.9L18.1 16.1M3.6 13.6L6.8 12.9L5.9 16.1M20.4 10.4L17.2 11.1L18.1 7.9',
    stroke: 2,
  },
  ornament: { d: 'M12 7A7.5 7.5 0 1 0 12.001 7ZM10 3.5H14V7.4H10Z' },
  stocking: { d: 'M8 2H15.5V14C15.5 18.5 12.4 21.5 8 21.5C5.3 21.5 3.6 20 3.6 18C3.6 16 5 14.8 8 14.2Z' },
  bell: { d: 'M12 2.5C8 2.5 6 5.5 6 9.5V14L3.5 17.5H20.5L18 14V9.5C18 5.5 16 2.5 12 2.5ZM9.8 18.6A2.2 2.2 0 0 0 14.2 18.6Z' },
  'candy-cane': { d: 'M9 22V8A4 4 0 0 1 17 8V10', stroke: 3.6 },
  gift: { d: 'M3 8.5H21V12.5H3ZM4.5 12.5H19.5V21H4.5ZM12 8.5C9.5 3.5 5.5 5 8 8.5ZM12 8.5C14.5 3.5 18.5 5 16 8.5Z' },
  moon: { d: 'M14.5 2.5A9.5 9.5 0 1 0 21.5 16A7.5 7.5 0 0 1 14.5 2.5Z' },
  polygon: { d: 'M4 8L9 3L16 5L21 11L17 20L8 19L3 14Z' },
};

export const SHAPE_NAMES: Record<ShapeKind, string> = {
  ...MOTIF_NAMES,
  rect: 'Rectangle',
  circle: 'Circle',
  star: 'Star',
  heart: 'Heart',
  tree: 'Tree',
  snowflake: 'Snowflake',
  ornament: 'Bauble',
  stocking: 'Stocking',
  bell: 'Bell',
  'candy-cane': 'Candy cane',
  gift: 'Gift',
  moon: 'Moon',
  polygon: 'Freehand',
};

/** The picker's always-visible first rows. */
export const SHAPE_COMMON: ShapeKind[] = ['star', 'heart', 'circle', 'rect', 'flower', 'leaf', 'sun', 'cloud'];

/** The rest, by occasion: one group shows at a time. */
export const SHAPE_GROUPS: { id: string; label: string; kinds: ShapeKind[] }[] = [
  { id: 'party', label: 'Birthday & party', kinds: ['balloon', 'cake', 'gift', 'present', 'mortarboard'] },
  { id: 'christmas', label: 'Christmas', kinds: ['tree', 'snowflake', 'ornament', 'stocking', 'bell', 'candy-cane'] },
  { id: 'spring', label: 'Easter & spring', kinds: ['egg', 'rabbit', 'bird'] },
  { id: 'night', label: 'Halloween & night', kinds: ['pumpkin', 'bat', 'moon', 'star-hole'] },
  { id: 'home', label: 'Home & summer', kinds: ['house', 'boat'] },
  { id: 'lights', label: 'Eid & Diwali', kinds: ['crescent', 'lantern', 'diya'] },
  { id: 'hanukkah', label: 'Hanukkah', kinds: ['hanukkiah', 'dreidel'] },
];

/** Shapes offered by the shape tool (polygon comes from the lasso). */
export const SHAPE_TOOL_KINDS: ShapeKind[] = [...SHAPE_COMMON, ...SHAPE_GROUPS.flatMap((g) => g.kinds)];

export function ShapeGlyph(props: { kind: ShapeKind; size?: number; color?: string }) {
  const def = SHAPE_ICONS[props.kind] ?? SHAPE_ICONS.rect;
  const c = props.color ?? 'currentColor';
  return (
    <svg width={props.size ?? 22} height={props.size ?? 22} viewBox="0 0 24 24" aria-hidden className="shape-glyph">
      {def.stroke ? (
        <path d={def.d} fill="none" stroke={c} strokeWidth={def.stroke} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d={def.d} fill={c} fillRule="evenodd" />
      )}
    </svg>
  );
}
