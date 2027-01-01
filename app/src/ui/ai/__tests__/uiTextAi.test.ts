/**
 * The AI surfaces' wording, order and small fixes.
 * - the generator adds nothing seasonal to a prompt (Gluesday is not Christmas-only);
 * - the generator dialog: "Ideas", a Quality caption, a named Seed box, an icon, no model names;
 * - the cutting mat: the cut bar matches the Cut section (Margin first, full skill readout), plain
 *   names (Colour range, Dotted outline, New wobble), one brush maximum, keys work after a slider,
 *   whole-selection actions above the fine smoothing, an honest AI chip when preparing failed;
 * - no "start.bat" in the Assets panel.
 * Source checks read the files with fs (the components need a browser to render).
 */
import { describe, expect, it } from 'vitest';
import { QUICK_PICKS, STYLE_MODS, buildPrompt } from '../prompts';

async function readSrc(rel: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: 'utf8'): string };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  const src = cwd.endsWith('/src') ? cwd : cwd + '/src';
  return fs.readFileSync(`${src}/${rel}`, 'utf8');
}

describe('generator prompts (R17)', () => {
  it('adds nothing seasonal: the prompt is the subject and the style', () => {
    const b = buildPrompt('a snowman', 'vintage', false);
    expect(b.prompt).not.toMatch(/christmas/i);
    expect(b.extra).toBe('');
    expect(buildPrompt('a birthday cake', 'retro50s', true).prompt).not.toMatch(/christmas|xmas/i);
  });

  it('no style phrase says "christmas"', () => {
    for (const s of STYLE_MODS) {
      expect(s.phrase).not.toMatch(/christmas/i);
      expect(s.cutoutPhrase ?? '').not.toMatch(/christmas/i);
    }
  });

  it('style names use plain words (no "Kid\'s")', () => {
    for (const s of STYLE_MODS) expect(s.label).not.toMatch(/\bkid/i);
    // the Christmas quick picks stay: they are ideas the user clicks on purpose
    expect(QUICK_PICKS.some((p) => /christmas/i.test(p.subject))).toBe(true);
  });
});

describe('GenerateDialog wording (R10-R15)', () => {
  it('general wording, a Quality caption, a named Seed box and the sparkle icon', async () => {
    const g = await readSrc('ui/ai/GenerateDialog.tsx');
    expect(g).not.toMatch(/Christmas ideas/);
    expect(g).not.toMatch(/“Make it”/);
    expect(g).not.toMatch(/Christmas idea/);
    expect(g).toMatch(/<div className="cm-label">Ideas<\/div>/);
    expect(g).toMatch(/ariaLabel="Seed/);
    expect(g).toMatch(/<Dialog title="Make a picture with AI" icon="sparkle"/);
    expect(g).toMatch(/<div className="gen-quality">\s*<div className="cm-label">Quality<\/div>/);
  });

  it('no model names in the Fast / Best hints or the ready chip', async () => {
    const g = await readSrc('ui/ai/GenerateDialog.tsx');
    expect(g).not.toMatch(/qualities\.(fast|quality)\.name/);
    expect(g).not.toMatch(/props\.name/);
    expect(g).toMatch(/hint: 'A second or two per picture'/);
    expect(g).toMatch(/hint: 'Slower, follows your words better'/);
    expect(g).toMatch(/title="The picture maker on this computer"/);
  });

  it('the time estimate counts an unknown model as not loaded and learns no load time', async () => {
    const g = await readSrc('ui/ai/GenerateDialog.tsx');
    expect(g).toMatch(/warm: new Set<Quality>\(\)/);
    expect(g).toMatch(/!memory\.warm\.has\(quality\)/);
    expect(g).toMatch(/memory\.warm\.add\(quality\)/);
    expect(g).toMatch(/if \(msPerImage > t\[q\] \* 4\) return;/);
  });

  it('the left column is wider and the idea list scrolls on its own', async () => {
    const css = await readSrc('ui/ai/ai.css');
    expect(css).toMatch(/\.gen-left \{[^}]*width: clamp\(430px, 40%, 560px\)/);
    // about four rows of ideas: "Ready to cut out" stays above the fold at 1600×1000 (measured headless)
    expect(css).toMatch(/\.gen-picks \{[^}]*max-height: 136px;[^}]*overflow-y: auto/);
    expect(css).toMatch(/\.gen-go-row > \.gen-quality \{/);
  });
});

describe('CuttingMat (R1-R9)', () => {
  it('plain names, no old labels', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    expect(m).not.toMatch(/label="Ants"/);
    expect(m).not.toMatch(/Wand tolerance/);
    expect(m).not.toMatch(/Make one with AI/);
    expect(m).not.toMatch(/>\s*Re-cut\s*</);
    // the wand's title has no direction of its own, so it is "Colour range": right = a wider range of colours (UI-96, docs/SLIDERS.md)
    expect(m).not.toMatch(/label="Colour match"/);
    expect(m).toMatch(/label="Colour range"/);
    expect(m).toMatch(/ends=\{\['Exact', 'Similar colours'\]\}/);
    expect(m).toMatch(/label="Dotted outline"/);
    expect(m).toMatch(/>\s*New wobble\s*</);
    expect(m).toMatch(/Make a picture with AI…/);
    expect(m).toMatch(/<span className="cm-label">View<\/span>/);
    // the commit button keeps "Re-cut it" when editing a piece
    expect(m).toMatch(/'Re-cut it'/);
  });

  it('one brush maximum for the slider and the ] key', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    expect(m).not.toMatch(/Math\.min\(400/);
    expect(m).toMatch(/const BRUSH_MAX_PX = 300;/);
    expect(m).toMatch(/Math\.min\(BRUSH_MAX_PX,/);
    expect(m).toMatch(/max=\{BRUSH_MAX_PX\}/);
  });

  it('the mat keys keep working after a slider or tick box (only text entry blocks them)', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    expect(m).toMatch(/t\.tagName === 'INPUT' && !\/\^\(range\|checkbox\|radio\|button\)\$\/i\.test/);
    // and the rule itself
    const isTyping = (tag: string, type = '') => tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !/^(range|checkbox|radio|button)$/i.test(type));
    expect(isTyping('INPUT', 'range')).toBe(false);
    expect(isTyping('INPUT', 'checkbox')).toBe(false);
    expect(isTyping('INPUT', 'text')).toBe(true);
    expect(isTyping('TEXTAREA')).toBe(true);
  });

  it('the cut bar: Margin around the subject (with ends) before Skill, full skill readout', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    const bar = m.slice(m.indexOf('className="cm-cutbar-sliders"'), m.indexOf('className="cm-cutbar-paper"'));
    expect(bar.indexOf('label="Margin around the subject"')).toBeGreaterThan(0);
    expect(bar.indexOf('label="Margin around the subject"')).toBeLessThan(bar.indexOf('label="Skill"'));
    expect(bar).toMatch(/ends=\{\['Into the subject', 'Wide border'\]\}/);
    expect(bar).toMatch(/format=\{formatSkill\} valueText=\{formatSkill\}/);
    expect(m).not.toMatch(/skillLabel/);
  });

  it('Touch up: Invert / All / Clear above Feather and Smooth', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    const touch = m.slice(m.indexOf('<Panel title="Touch up"'), m.indexOf('className="cm-cutbar"'));
    const grow = touch.indexOf('label="Grow / shrink by"');
    const invert = touch.indexOf("op('Invert'");
    const feather = touch.indexOf('label="Feather / smooth outline"');
    const view = touch.indexOf('cm-row cm-view');
    expect(grow).toBeGreaterThan(0);
    expect(grow).toBeLessThan(invert);
    expect(invert).toBeLessThan(feather);
    expect(feather).toBeLessThan(view);
  });

  it('the view tints have names; the AI chip says when preparing failed', async () => {
    const m = await readSrc('ui/ai/CuttingMat.tsx');
    expect(m).toMatch(/<SwatchButton [^\n]* label=\{what\} active=\{tint === t\}/);
    // (the kit's paint sample says both: its name, and whether it is on)
    const kit = await readSrc('ui/kit/index.tsx'), swatch = kit.slice(kit.indexOf('export function SwatchButton'), kit.indexOf('export function PrintButton'));
    expect(swatch).toMatch(/aria-label=\{props\.label\}\s*aria-pressed=\{props\.active\}/);
    expect(m).toMatch(/state === 'online' && prep === 'error'[\s\S]{0,200}AI selection unavailable: select by hand/);
  });
});

describe('AssetsPanel (R18-R19)', () => {
  it('no start.bat, no Christmas-only wording, no graphics-card name', async () => {
    const a = await readSrc('ui/ai/AssetsPanel.tsx');
    expect(a).not.toMatch(/start\.bat/);
    expect(a).not.toMatch(/Christmas bits/);
    expect(a).toMatch(/AI helper off \(restart Gluesday\)/);
    expect(a).not.toMatch(/health\.gpu\.replace/);
  });
});
