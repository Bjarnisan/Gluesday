/** Words of letters that are each cut from a paper of their own (CutoutTitle, ./index.tsx). By themselves, because the first page of all shows the program's name. */
import type { CSSProperties } from 'react';
import type { UiTheme } from '../theme/themes';
import { chipPolygon, hash32, strHash } from './paperGeometry';
import './cutoutLetters.css';

/** The program's name as the UI shows it (the window title is in index.html). */
export const APP_NAME = 'Gluesday';
/**
 * Seed of the ransom-letter logo (`<CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} />`): picked
 * so every letter reads well in all six UI themes at the menu-bar size (19 px, 1x-1.5x screens).
 * Avoided: Permanent Marker "a" (reads "4"), Berkshire Swash "d" (reads "∂"), and an "l" in a
 * slab/wedge-serif or typewriter face (Ultra, Rye, Alfa Slab One, Special Elite, Courier Prime: reads "1").
 * Neighbouring letters also sit on different papers. Re-check all themes if the fonts or papers change.
 */
export const APP_LOGO_SEED = 186;

export function CutoutLetters(props: { text: string; theme: UiTheme; size?: number; className?: string; seed?: number }) {
  const { theme } = props;
  const base = props.seed ?? strHash(props.text);
  let li = 0;
  return (
    <span className={`pk-cutout-title ${props.className ?? ''}`} style={{ fontSize: props.size }} aria-label={props.text} role="img">
      {props.text.split(' ').map((word, wi) => (
        <span key={wi} className="pk-cutout-word">
          {[...word].map((ch) => {
            const i = li++;
            const s = hash32(base, i * 3 + 1);
            const paper = theme.letterPapers[Math.floor(hash32(base, i * 3 + 2) * theme.letterPapers.length)];
            const font = theme.letterFonts[Math.floor(hash32(base, i * 3 + 3) * theme.letterFonts.length)];
            const rotDeg = (s - 0.5) * 11;
            const dy = (hash32(base, i * 7 + 5) - 0.5) * 0.12;
            const scale = 0.9 + hash32(base, i * 5 + 4) * 0.22;
            return (
              <span
                key={i}
                className="pk-cutout-letter"
                aria-hidden
                style={
                  {
                    ['--rot' as string]: `${rotDeg.toFixed(1)}deg`,
                    ['--dy' as string]: `${dy.toFixed(3)}em`,
                    ['--lp' as string]: paper.bg,
                    ['--li' as string]: paper.ink,
                    ['--chip-clip' as string]: chipPolygon(strHash(props.text) + i * 13, 2.2),
                    fontFamily: `'${font}', var(--ui-font-title)`,
                    fontSize: `${scale.toFixed(2)}em`,
                  } as CSSProperties
                }
              >
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
