import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CaptureBadge, CaptureNote, CaptureSummary, captureTooltip } from './CaptureBadge';
import { captureCounts, normalizeLibrary } from './library';

const [cat] = normalizeLibrary({
  categories: [
    {
      slug: '10-styles',
      images: [
        { file: 'real.jpg', capture: 'photo', realism_use: 'ground-truth', capture_note: 'Phone photo on a desk.' },
        { file: 'scan.jpg', capture: 'scan', realism_use: 'mood-only', capture_disputed: true, capture_note: 'A: scan / B: photo' },
        { file: 'render.jpg', capture: 'render', realism_use: 'mood-only', capture_note: "Project's own render" },
        { file: 'ai.jpg', capture: 'ai-generated' },
        { file: 'none.jpg' },
      ],
    },
  ],
});
const im = Object.fromEntries(cat.images.map((i) => [i.file, i]));

describe('capture badge markup', () => {
  it('real photo: solid stamp with a tick, no extra marks', () => {
    const html = renderToStaticMarkup(<CaptureBadge img={im['real.jpg']} />);
    expect(html).toContain('rf-cb rf-g-real rf-k-photo');
    expect(html).toContain('✓');
    expect(html).toContain('Real photo');
    expect(html).not.toContain('rf-mood');
    expect(html).not.toContain('rf-disp');
  });

  it('disputed mood-only scan: real stamp + mood only + disputed', () => {
    const html = renderToStaticMarkup(<CaptureBadge img={im['scan.jpg']} />);
    expect(html).toContain('rf-g-real rf-k-scan');
    expect(html).toContain('mood only');
    expect(html).toContain('disputed ?');
    const tip = captureTooltip(im['scan.jpg']);
    expect(tip.split('\n')).toEqual(['Scan: A flatbed or copy-stand scan of a real object', 'Disputed: the auditors classified it differently.', 'Mood only: do not calibrate realism on this picture.', 'A: scan / B: photo']);
  });

  it('render and AI: hatched "other" pill without a tick; unlabelled: neutral', () => {
    const r = renderToStaticMarkup(<CaptureBadge img={im['render.jpg']} />);
    expect(r).toContain('rf-g-other rf-k-render');
    expect(r).not.toContain('✓');
    expect(renderToStaticMarkup(<CaptureBadge img={im['ai.jpg']} />)).toContain('AI generated');
    const n = renderToStaticMarkup(<CaptureBadge img={im['none.jpg']} />);
    expect(n).toContain('rf-g-none rf-k-none');
    expect(n).toContain('Unlabelled');
    // small size: only the short kind label (the tooltip still says "mood only")
    const sm = renderToStaticMarkup(<CaptureBadge img={im['render.jpg']} size="sm" />);
    expect(sm).not.toContain('rf-mood');
    expect(sm).toContain('Mood only: do not calibrate');
  });

  it('capture note and per-kind summary', () => {
    const note = renderToStaticMarkup(<CaptureNote img={im['render.jpg']} open />);
    expect(note).toContain('Why “Render”?');
    expect(note).toContain("Project&#x27;s own render");
    expect(renderToStaticMarkup(<CaptureNote img={im['scan.jpg']} />)).toContain('Disputed: how was this made?');
    const sum = renderToStaticMarkup(<CaptureSummary counts={captureCounts(cat.images)} />);
    expect(sum).toMatch(/Real photo<b>1<\/b>/);
    expect(sum).toContain('2 real');
    expect(sum).toContain('2 not real');
    expect(sum).toContain('1 unlabelled');
  });
});
