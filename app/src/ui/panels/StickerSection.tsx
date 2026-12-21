/**
 * Sticker section (GLU-128): turns an image or shape piece into a die-cut sticker (printed border, white or clear backing, cut
 * by a machine). Section level "all" (its settings are "more"): a beginner never meets it. Border width: right = wider border.
 */
import type { ImageLayer, ShapeLayer } from '../../model/types';
import { DEFAULT_STICKER, STICKER_OUTLINE_MAX_MM, type StickerAttr, type StickerBacking } from '../../model/sticker';
import { ChoiceChips, Slider, Toggle } from '../kit';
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

export function StickerSection(props: { layer: ImageLayer | ShapeLayer }) {
  const { layer } = props;
  const s = layer.sticker;
  const change = (patch: Partial<StickerAttr>, label: string, coalesce?: string) => setSticker(layer.id, { ...(s ?? DEFAULT_STICKER), ...patch }, label, coalesce);
  return (
    <Section title="Sticker" id="sticker" level="all" className="pp-sticker">
      <Setting level="more" changed={!!s}>
        <Toggle
          label="Die-cut sticker"
          checked={!!s}
          hint="Print this piece as a vinyl sticker with a border, cut out by a machine (clean edges at every skill)"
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
            <div className="pp-sub">Backing</div>
            <ChoiceChips<StickerBacking>
              ariaLabel="Sticker backing"
              value={s.backing}
              columns={2}
              options={[
                { value: 'white', label: 'White', hint: 'Opaque white vinyl border' },
                { value: 'clear', label: 'Clear', hint: 'Clear film: only a faint cool tint shows in the border' },
              ]}
              onChange={(v) => change({ backing: v }, 'Sticker backing')}
            />
          </Setting>
        </>
      )}
    </Section>
  );
}
