/**
 * Sticker section (GLU-128): turns an image or shape piece into a die-cut sticker (printed border, white or clear backing, cut
 * by a machine). Section level "all" (its settings are "more"): a beginner never meets it. Border width: right = wider border.
 */
import type { ImageLayer, ShapeLayer, TextLayer } from '../../model/types';
import { DEFAULT_STICKER, STICKER_OUTLINE_MAX_MM, type StickerAttr } from '../../model/sticker';
import { Slider, Toggle } from '../kit';
import { Section } from './controls';
import { Setting } from '../level/Setting';
import { editLayers } from './layerOps';
import { mm } from './format';

/** Sets (or, with undefined, removes) the sticker of a layer: one undo step. */
export function setSticker(layerId: string, next: StickerAttr | undefined, label: string, coalesce?: string): void {
  editLayers(
    [layerId],
    (l) => {
      if (l.kind !== 'image' && l.kind !== 'shape' && l.kind !== 'text') return;
      if (next) l.sticker = { ...next };
      else delete l.sticker;
    },
    label,
    coalesce,
  );
}

export function StickerSection(props: { layer: ImageLayer | ShapeLayer | TextLayer }) {
  const { layer } = props;
  const s = layer.sticker;
  // (a picture is what one makes a sticker of: the simple interface offers it there)
  const picture = layer.kind === 'image';
  const change = (patch: Partial<StickerAttr>, label: string, coalesce?: string) => setSticker(layer.id, { ...(s ?? DEFAULT_STICKER), ...patch }, label, coalesce);
  return (
    <Section title="Sticker" id="sticker" level={picture ? 'simple' : 'all'} sectionChanged={!!s} className="pp-sticker">
      <Setting level={picture ? 'simple' : 'more'} changed={!!s}>
        <Toggle
          label="Die-cut sticker"
          checked={!!s}
          hint={layer.kind === 'text' ? 'Print every letter as its own vinyl sticker with a border, cut out by a machine (clean edges at every skill)' : 'Print this piece as a vinyl sticker with a border, cut out by a machine (clean edges at every skill)'}
          onChange={(on) => setSticker(layer.id, on ? { ...DEFAULT_STICKER } : undefined, on ? 'Make sticker' : 'Remove sticker')}
        />
      </Setting>
      {s && (
        <>
          <Setting level="more">
            <Slider
              label="Border width"
              fx="margin"
              value={s.outlineMm}
              min={0}
              max={5}
              step={0.1}
              ends={['None', 'Wide']}
              format={mm}
              hint="Width of the printed border between the picture and the die cut (0 = cut right on the picture)"
              onChange={(v) => change({ outlineMm: Math.min(STICKER_OUTLINE_MAX_MM, Math.max(0, v)) }, 'Sticker border', 'sticker-border')}
            />
          </Setting>
          <Setting level="more">
            <Slider
              label="Glossy"
              fx="reflections"
              value={s.gloss}
              min={0}
              max={1}
              step={0.05}
              ends={['Matte', 'Glossy']}
              format={(v) => `${Math.round(v * 100)}%`}
              hint="Matte vinyl on the left, shiny laminate on the right"
              onChange={(v) => change({ gloss: Math.min(1, Math.max(0, v)) }, 'Sticker gloss', 'sticker-gloss')}
            />
          </Setting>
          <Setting level="more">
            <Toggle
              label="Clear backing"
              checked={s.backing === 'clear'}
              hint="Print on clear film: the card shows through everywhere the picture has no ink, with only a faint sheen of film left (off = opaque white vinyl border)"
              onChange={(on) => change({ backing: on ? 'clear' : 'white' }, 'Sticker backing')}
            />
          </Setting>
          <Setting level="more">
            <Toggle
              label="Show backing sheet"
              checked={!!s.liner}
              hint="Show the peel-off backing paper the sticker sits on: a little wider than the die cut, with a thin cut line"
              onChange={(on) => {
                const next: StickerAttr = { ...s };
                if (on) next.liner = true;
                else delete next.liner;
                setSticker(layer.id, next, 'Sticker backing sheet');
              }}
            />
          </Setting>
        </>
      )}
    </Section>
  );
}
