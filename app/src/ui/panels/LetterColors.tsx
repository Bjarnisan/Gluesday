/**
 * Per-letter colours of cut-out lettering (a headline feature): every letter is shown as a little
 * paper chip in the colour the renderer will use (fonts/layout resolveLetterColors). Click a chip
 * to pick its paper; palette presets, shuffle, one colour, alternate and random modes.
 * Picking one letter first "materialises" the current colours, so no other letter jumps.
 * OWNER: panels/viewport (UI) agent.
 */
import type { Draft } from 'immer';
import type { Project, RGB, TextColorMode, TextLayer } from '../../model/types';
import { isZeroWidth } from '../../fonts/layout';
import { resolveLayerLetterColors } from '../../fonts/lettering';
import { LETTER_PRESETS, materializedLetterColors, remapToPalette, sameColor, shuffledLetterColors, withLetterColor } from './letterColorOps';
import { getFont } from '../../fonts/registry';
import { LETTERING_PRESET_COLOURS, getStyle, letteringPalette } from '../../model/styles';
import { Button, ChoiceChips, ColorSwatch, CHRISTMAS_SWATCHES, type SwatchGroup } from '../kit';
import { Section } from './controls';
import { Setting } from '../level/Setting';
import { editLayers, luminance } from './layerOps';
import { PAPER } from '../../model/paperColours';

function edit(layer: TextLayer, recipe: (l: Draft<TextLayer>) => void, label: string, coalesce?: string) {
  editLayers([layer.id], (l) => recipe(l as Draft<TextLayer>), label, coalesce);
}

const same = sameColor;

export { LETTER_PRESETS, materializedLetterColors, withLetterColor, remapToPalette, shuffledLetterColors };

type LetterToken = { kind: 'word'; start: number; chars: string[] } | { kind: 'space'; start: number } | { kind: 'break'; start: number };

/** Splits the text (as code points) into words, spaces and line breaks, keeping string indices. */
function letterTokens(chars: string[]): LetterToken[] {
  const out: LetterToken[] = [];
  let word: { kind: 'word'; start: number; chars: string[] } | null = null;
  chars.forEach((ch, i) => {
    if (ch === '\n' || !ch.trim()) {
      word = null;
      out.push({ kind: ch === '\n' ? 'break' : 'space', start: i });
    } else {
      if (!word) {
        word = { kind: 'word', start: i, chars: [] };
        out.push(word);
      }
      word.chars.push(ch);
    }
  });
  return out;
}

const COLOR_MODES: { value: TextColorMode; label: string; hint: string }[] = [
  { value: 'single', label: 'One colour', hint: 'Every letter cut from the same paper (the first palette colour)' },
  { value: 'alternate', label: 'Alternate', hint: 'Letters cycle through the palette' },
  { value: 'palette-random', label: 'Random', hint: 'Random picks from the palette (no two neighbours alike)' },
  { value: 'custom', label: 'Per letter', hint: 'Every letter keeps the colour you gave it — click a letter below' },
];

function PresetStrip(props: { colors: string[]; name: string; active: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`pp-preset ${props.active ? 'is-active' : ''}`} title={props.name} aria-label={`Palette: ${props.name}`} onClick={props.onPick}>
      {props.colors.slice(0, 5).map((c, i) => (
        <span key={i} style={{ background: c, ['--k' as string]: i } as React.CSSProperties} />
      ))}
    </button>
  );
}

export function LetterColors(props: { project: Project; layer: TextLayer }) {
  const { project, layer } = props;
  const style = getStyle(project.styleId);
  const font = getFont(layer.fontId);
  const chars = [...layer.text];
  // the colours exactly as on the card: the layer's own font says which characters it can cut
  const colors = resolveLayerLetterColors(layer);
  const palette = layer.palette;

  const setLetters = (idx: number[], c: RGB, label = 'Letter colour') =>
    edit(
      layer,
      (l) => {
        l.letterColors = withLetterColor(l as TextLayer, idx, c);
        l.colorMode = 'custom';
      },
      label,
    );
  const unsetLetter = (i: number) =>
    edit(
      layer,
      (l) => {
        const arr = materializedLetterColors(l as TextLayer);
        arr[i] = null; // follows the palette cycle again
        while (arr.length && arr[arr.length - 1] == null) arr.pop();
        l.letterColors = arr;
        l.colorMode = 'custom';
      },
      'Letter colour',
    );
  const setPalette = (next: RGB[], label: string) =>
    edit(
      layer,
      (l) => {
        if (l.letterColors.some(Boolean)) l.letterColors = remapToPalette(l.letterColors, l.palette, next);
        l.palette = next.slice();
      },
      label,
    );
  const setPaletteColor = (i: number, c: RGB) =>
    edit(
      layer,
      (l) => {
        const old = l.palette[i];
        l.palette[i] = c;
        // letters that were given this palette colour follow the change
        if (old) l.letterColors = l.letterColors.map((x) => (same(x, old) ? c : x));
      },
      'Palette colour',
      `pal${i}`,
    );
  const shuffle = () =>
    edit(
      layer,
      (l) => {
        l.letterColors = shuffledLetterColors(l.text, l.palette.length ? l.palette : style.palette, (Date.now() ^ l.seed) >>> 0);
        l.colorMode = 'custom';
      },
      'Shuffle letter colours',
    );

  const swatchGroups = (cur: string): SwatchGroup[] => {
    const pal = palette.length ? palette : style.palette;
    const more = [...new Set([...style.palette, ...CHRISTMAS_SWATCHES].map((c) => c.toLowerCase()))].filter((c) => !pal.some((p) => same(p, c)));
    return [
      { label: 'This lettering’s palette', colors: pal.some((p) => same(p, cur)) ? pal : [...pal, cur] },
      { label: 'More papers', colors: more },
    ];
  };

  const presets = [
    // the style's colours that read on its card first (letteringPalette, as new lettering): follows a style switch
    { id: 'style', name: `Style: ${style.name}`, colors: letteringPalette(style, LETTERING_PRESET_COLOURS) },
    ...(font.palette?.length ? [{ id: 'font', name: `Font: ${font.name}`, colors: font.palette.slice(0, 5) }] : []),
    ...LETTER_PRESETS,
  ];
  const activePreset = presets.find((p) => p.colors.length === palette.length && p.colors.every((c, i) => same(c, palette[i])))?.id;

  return (
    <Section title="Letter colours" id="text-colors" level="simple" collapsible className="pp-text-colors">
      <Setting level="simple">
      <div className="pp-letters" role="group" aria-label="Colour of each letter">
        {letterTokens(chars).map((tok) =>
          tok.kind === 'break' ? (
            <span key={tok.start} className="pp-letter-break" />
          ) : tok.kind === 'space' ? (
            <span key={tok.start} className="pp-letter-space" />
          ) : (
            // a word's chips stay together on one line
            <span key={tok.start} className={`pp-letter-word ${tok.chars.length > 9 ? 'is-long' : ''}`}>
              {tok.chars.map((ch, k) => {
                const i = tok.start + k;
                // emoji / characters the cut-out fonts can't draw get no paper (and no colour)
                if (colors[i] == null)
                  return isZeroWidth(ch) ? null : (
                    <span key={i} className="pp-letter-skip" title={`“${ch}” is not cut from paper`}>
                      {ch}
                    </span>
                  );
                const c = colors[i] ?? palette[0] ?? PAPER.red;
                const own = layer.colorMode === 'custom' && !!layer.letterColors[i];
                const wordIdx = tok.chars.map((_, j) => tok.start + j);
                const sameIdx = chars.map((x, j) => (x.toLowerCase() === ch.toLowerCase() ? j : -1)).filter((j) => j >= 0);
                return (
                  <ColorSwatch
                    key={i}
                    color={c}
                    label={`Colour of “${ch}”`}
                    title={`“${ch}” — click to pick its paper`}
                    className={`pp-letter-chip ${luminance(c) > 0.45 ? 'is-light' : ''} ${own ? 'is-own' : ''}`}
                    groups={swatchGroups(c)}
                    onChange={(nc) => setLetters([i], nc)}
                    footer={(close) => (
                      <>
                        {sameIdx.length > 1 && (
                          <Button size="sm" variant="plain" onClick={() => (setLetters(sameIdx, c, `Colour every “${ch}”`), close())} title={`Give every “${ch}” this letter's colour`}>
                            every “{ch}”
                          </Button>
                        )}
                        {wordIdx.length > 1 && (
                          <Button size="sm" variant="plain" onClick={() => (setLetters(wordIdx, c, 'Colour word'), close())} title="Give the whole word this letter's colour">
                            whole word
                          </Button>
                        )}
                        {own && (
                          <Button size="sm" variant="plain" onClick={() => (unsetLetter(i), close())} title="Let this letter follow the palette again">
                            palette
                          </Button>
                        )}
                      </>
                    )}
                  >
                    <span className="pp-letter-ch" aria-hidden>
                      {ch}
                    </span>
                  </ColorSwatch>
                );
              })}
            </span>
          ),
        )}
        {!chars.some((c) => c.trim()) && <span className="pp-soft">Type some text first.</span>}
      </div>
      <p className="pp-desc pp-letters-hint">Click a letter to pick its paper.</p>
      </Setting>
      {/* order: the palette (presets, then its colours), how letters get their colour, then the
          one-off actions */}
      <Setting level="simple">
      <div className="pp-sub">Palette</div>
      <div className="pp-presets" role="group" aria-label="Palette presets">
        {presets.map((p) => (
          <PresetStrip key={p.id} name={p.name} colors={p.colors} active={activePreset === p.id} onPick={() => setPalette(p.colors, `Palette: ${p.name}`)} />
        ))}
      </div>
      </Setting>
      <Setting level="more">
      <div className="pp-palette">
        {palette.map((c, i) => (
          <span key={i} className="pp-pal-item">
            <ColorSwatch color={c} groups={[{ label: '', colors: [...new Set([...style.palette, ...CHRISTMAS_SWATCHES])] }]} label={`Palette colour ${i + 1}`} onChange={(nc) => setPaletteColor(i, nc)} />
            {palette.length > 1 && (
              <button type="button" className="pp-pal-x" title="Remove colour" aria-label={`Remove palette colour ${i + 1}`} onClick={() => edit(layer, (l) => void l.palette.splice(i, 1), 'Remove colour')}>
                ×
              </button>
            )}
          </span>
        ))}
        {palette.length < 10 && (
          <Button
            size="sm"
            icon="plus"
            title="Add a colour"
            onClick={() => edit(layer, (l) => void l.palette.push([...style.palette, ...CHRISTMAS_SWATCHES].find((c) => !l.palette.some((p) => same(p, c))) ?? '#ffffff'), 'Add colour')}
          />
        )}
      </div>
      </Setting>
      <Setting level="more">
      <div className="pp-sub">How letters get their colour</div>
      <ChoiceChips<TextColorMode> value={layer.colorMode} columns={2} options={COLOR_MODES} onChange={(v) => edit(layer, (l) => void (l.colorMode = v), 'Colour mode')} />
      </Setting>
      <div className="pp-actions pp-letter-actions">
        <Setting level="more">
        <Button size="sm" icon="sparkle" onClick={shuffle} title="Give every letter a random colour from the palette">
          Shuffle
        </Button>
        </Setting>
        <Setting level="simple">
        <ColorSwatch
          color={palette[0] ?? PAPER.red}
          label="One colour for every letter"
          title="Cut every letter from the same paper: pick it"
          className="pp-onecolour"
          groups={swatchGroups(palette[0] ?? PAPER.red)}
          onChange={(c) =>
            edit(
              layer,
              (l) => {
                // the picked paper becomes the first palette colour (the one 'One colour' uses)
                const rest = l.palette.filter((p) => !same(p, c));
                l.palette = [c, ...rest].slice(0, 10);
                l.colorMode = 'single';
              },
              'One colour',
            )
          }
        >
          <span className="pp-onecolour-label">One colour…</span>
        </ColorSwatch>
        </Setting>
        <Setting level="more">
        <Button
          size="sm"
          variant="plain"
          disabled={!layer.letterColors.some((c) => c) && layer.colorMode !== 'custom'}
          onClick={() =>
            edit(
              layer,
              (l) => {
                l.letterColors = [];
                if (l.colorMode === 'custom') l.colorMode = 'alternate';
              },
              'Clear letter colours',
            )
          }
          title="Forget the per-letter colours: letters cycle through the palette again"
        >
          Clear
        </Button>
        </Setting>
      </div>
    </Section>
  );
}
