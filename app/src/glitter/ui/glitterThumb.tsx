/**
 * Layers-panel thumbnail of a glitter layer: a small swatch of flakes in the layer's first colour (a stand-in; the real
 * thumbnail of the deposit comes with the glitter tool). Pure markup: no engine, no canvas, so it renders in node tests.
 */
import { Icon } from '../../ui/kit';
import { mulberry32 } from '../../util/random';
import { inkOfKey } from '../deposit/format';
import { DEFAULT_GLITTER_INK, GLITTER_INKS, type GlitterLayer } from '../model';

const SIZE = 40;
const FLAKES = 26;

/** The sheen colour of an ink id or lattice key such as 'gold:chunky' (gold for an unknown one). */
export function inkHex(id: string | undefined): string {
  const colour = id === undefined ? DEFAULT_GLITTER_INK : inkOfKey(id);
  const ink = GLITTER_INKS.find((i) => i.id === colour);
  return (ink ?? GLITTER_INKS[0]).hex;
}

/** Flake positions of a swatch, from the layer's seed: the same layer always shows the same swatch. */
export function swatchFlakes(seed: number): { x: number; y: number; r: number; a: number }[] {
  const rnd = mulberry32(seed >>> 0);
  const out: { x: number; y: number; r: number; a: number }[] = [];
  for (let i = 0; i < FLAKES; i++) out.push({ x: 4 + rnd() * (SIZE - 8), y: 4 + rnd() * (SIZE - 8), r: 1 + rnd() * 1.3, a: 0.6 + rnd() * 0.4 });
  return out;
}

export function GlitterThumb(props: { layer: GlitterLayer }) {
  const { layer } = props;
  // nothing poured yet: the plain icon, like an empty glue layer
  if (!layer.depositId) {
    return (
      <span className="lp-thumb lp-thumb-glitter">
        <Icon name="glitter" />
      </span>
    );
  }
  const fill = inkHex(layer.inks[0]);
  return (
    <span className="lp-thumb lp-thumb-glitter">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        {swatchFlakes(layer.seed).map((f, i) => (
          <circle key={i} cx={f.x.toFixed(1)} cy={f.y.toFixed(1)} r={f.r.toFixed(2)} fill={fill} opacity={f.a} stroke="rgba(60, 45, 30, 0.35)" strokeWidth={0.4} />
        ))}
      </svg>
    </span>
  );
}
