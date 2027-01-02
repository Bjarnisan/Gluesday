/**
 * look.cut.skill is a LADDER value (model/skill.ts: Daycare 0 .. Weekend crafter .5 .. Master paper artist .75 ..
 * God-like 1). The physical generators are calibrated on the RESEARCH index, so every reader outside the cut tools
 * converts with ladderToResearch (cut/ itself converts once, in cut/index.ts, with skillScales). Render defaults
 * design B.2 / gate G24: the styles' ladder values must never reach a research-calibrated reader raw, or every style
 * cuts and letters clumsier than intended.
 */
import { describe, expect, it } from 'vitest';
import { STYLE_IDS, STYLE_SKILL } from '../styleIds';
import { getStyle } from '../styles';
import { ladderToResearch } from '../skill';

// node:fs without @types/node (the app tsconfig is browser-only), as styleDefaults.test.ts
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}
const nodeFs = async (): Promise<NodeFs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';

/** App sources under src/ (relative), without tests, the harness (test tooling) and the cut tools (they convert in index.ts). */
function sources(fs: NodeFs, dir = SRC, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!['__tests__', 'node_modules', 'harness'].includes(e.name) && r !== 'cut') out.push(...sources(fs, `${dir}/${e.name}`, r));
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(r);
  }
  return out;
}

/** Code of a line without its // comment; doc-comment lines are dropped. */
const code = (line: string): string => (/^\s*(\*|\/\*\*?)/.test(line) ? '' : line.replace(/\/\/.*$/, ''));

/**
 * Reads that legitimately pass the LADDER value on (file -> the reason). Everything else that reads `cut.skill`
 * must convert on the same line.
 */
const LADDER_PASS_THROUGH: Record<string, RegExp> = {
  // the handling marks take the ladder value and convert inside imperfections() (checked below)
  // the lip of a dull knife or punch: bladeLip looks the blade up by ladder level (cut/scale.ts)
  'render/Renderer.ts': /skill:\s*look\.cut\.skill\s*,|bladeLip\('punch', look\.cut\.skill\) : look\.cut\.tool === 'knife' \? bladeLip\('knife', look\.cut\.skill\)/,
  // a sticker: how well it was rubbed down is a plain 0..1 of the ladder (sticker/filmContact.ts, build/stickerPiece.ts)
  'build/stickerSource.ts': /filmSkill: src\.look\.cut\.skill|rubbedDown\(src\.look\.cut\.skill,/,
  // the cutting mat compares and copies ladder with ladder
  'ui/ai/CuttingMat.tsx': /Math\.abs\(m\.skill - s\.cut\.skill\)/,
  'ui/ai/mat/place.ts': /skill:\s*look\.cut\.skill\s*,/,
  // a piece put back from the desk: how crooked and how damaged are tables with one entry per ladder level (desk/mend.ts at)
  'desk/mend.ts': /const skill = look\.cut\.skill;/,
  // lifted corners: model/skillTasks.ts taskSkill takes the ladder value
  'build/cornerLift.ts': /taskSkill\(look\.cut\.skill, 'glue\.stick'\)/,
  // how well a piece was pressed down beside what it laps over: a plain 0..1 of the ladder, no cutting table
  'three/scene3d/lieDown.ts': /handOf = \(p: BuiltPiece\): number => Math\.min\(1, Math\.max\(0, p\.look\.cut\.skill\)\)/,
  // the cut edge in a ray traced photo: messOf (raytrace/shape/life.ts) looks its value up by ladder level
  'raytrace/shape/look.ts': /messOf\(s\.piece\?\.look\.cut\.skill \?\? 0\.5\)/,
  // handwriting and drawing: the hand (fonts/handwriting, build/marks) is calibrated on the ladder itself
  'build/written.ts': /writeJob\(project, layer, look\.cut\.skill, pxPerMm\)/,
  // how much sheets of one colour differ is told per ladder level (model/pulp.ts)
  'build/builder.ts': /sheetColour\(project\.id, look\.paper\.type, colour, look\.cut\.skill\)/,
  'ui/panels/WrittenProps.tsx': /const skill = effectiveLook\(project, layer\)\.cut\.skill;/,
  'ui/viewport/DrawSurface.tsx': /const skill = resolveLook\(p, layer, getStyle\(p\.styleId\)\)\.cut\.skill;/,
  // mirrored letters are a matter of the ladder level (none from Weekend crafter up)
  // and setting letters in a line is a task of the skill model, on the ladder
  // how much of the hand is left in a drawn letter: beyondHumanScale takes the ladder
  'fonts/common.ts': /beyondHumanScale\(pieceLook\(env\)\.cut\.skill\)|const skill = \(env\.ctx as SourceContext \| undefined\)\?\.look\?\.cut\.skill;/, // (the second: ownCopy, a table by ladder stop)
  // letters a small child draws shut: childScale takes the ladder; who draws curves round is a matter of the named level
  'fonts/paperFonts.ts': /(childScale|nearestStop)\(pieceLook\(env\)\.cut\.skill\)/,
  'fonts/layout.ts': /mirrorChance\(env\.ctx\.look\.cut\.skill\)|handSetting\(env\.ctx\.look\.cut\.skill,/,
  'ui/panels/KindProps.tsx': /handWonkiness\(effectiveLook\(project, layer\)\.cut\.skill\)/,
  // punched dots: skillRow (cut/scale.ts) takes the ladder value: where the dots sit, a dot over the edge of the sheet
  'fonts/punch.ts': /pieceLook\(env\)\.cut\.skill : 0\.5;|skillRow\('M', look\.cut\.skill, BITTEN\)/,
  // wet glue: wetSkillMult takes the ladder value (Daycare 0 .. God-like 1) and maps it to 1.5x .. 0.5x
  // (pressBubbleShow reads the ladder skill on purpose: beyondHumanScale converts it itself and (1 - skill) is the plain 0..1 clumsiness)
  // how hard the maker presses a piece down is told on the ladder (glue/contact.ts defaultPressing)
  'glue/contact.ts': /defaultPressing\(look\.cut\.skill\)/,
  // the overlay cache key only tells hands apart
  'glue/gluePass.ts': /piece\.look\.cut\.skill\}\|/,
  'glue/glueMap.ts': /wetSkillMult\(look\.cut\.skill\)|beyondHumanScale\(look\.cut\.skill\)|(curlHand|slip)\(look\.cut\.skill|skill: args\.look\.cut\.skill,/, // curlHand / slip: the task curves (model/skillTasks) take the ladder;  // last: PaintArgs.skill, a deliberate raw ladder pass-through (painters.ts physicsOf -> beyondPhysicsScale)
  // snowflake: the ladder value feeds beyondHumanScale / beyondPhysicsScale (God-like: no layer slip, scissors limit x.75)
  'build/shapes.ts': /const ladder = look\.cut\.skill;/,
  // watercolour: the painter's tables have one entry per ladder level (watercolourPaint.ts bySkill)
  // and foam pads: whether they are tucked in is a ladder level compared with a ladder level (PADS_HIDDEN)
  // and what is left of a pencil line: a table over the ladder levels (cut/templateLine.ts remainsOf)
  'build/rasterize.ts': /skill: src\.look\.cut\.skill,|src\.look\.cut\.skill >= PADS_HIDDEN\) tuckPads|paintRemains\(.*, rings, look\.cut\.skill, key\)/,
  // delete motion: OutcomeInput.skill is the ladder value (tugRisk takes the ladder; care = the ladder less the mood)
  // a sticker's slip as it is laid: its table has one entry per ladder level (sticker/laySlip.ts)
  'ui/menus/actions.ts': /laidTransform\(l\.transform, l\.id, look\.cut\.skill,/,
  'state/pieceDefaults.ts': /laidTransform\(.*effectiveLookOf\(project, l\)\.cut\.skill, project\.canvas\.dpi\)/,
  // paper pressed down over a cord: how evenly goes by the ladder itself, from Daycare 0 to God-like 1 (craftbox/pressOver.ts knots)
  'craftbox/underPaper.ts': /const handOf = \(p: BuiltPiece\): number => p\.look\.cut\.skill;/,
  // the craft box: the ladder value sets how neatly a thing is glued and sewn (craftbox/model craftSkill)
  'craftbox/model.ts': /return layer\.look\.cut\?\.skill \?\?/,
  // a mechanism: how it jams, catches or glides is told per ladder level (mech/physics.ts)
  'mech/left.ts': /return \(main && resolveLook\(p, main\)\.cut\.skill\) \?\? 0\.5;/,
  // sewing: how even the stitches are is told per ladder level (craftbox/stitches.ts); the kit plans the same holes
  'craftbox/sewn.ts': /skill: look\.cut\.skill,/,
  'export/kitDraw.ts': /look\.cut\.skill, layer\.seed/,
  'fx/director.ts': /skill:\s*look\.cut\.skill\s*,/,
  // the card comes alive: how far a piece gets is a matter of the ladder itself (God-like 1: no mistakes, alive/plan.ts)
  'alive/plan.ts': /skill: look\.cut\.skill, glue,/,
  // the making-of film: below Master (.75 on the ladder) one letter is laid crooked and nudged; writeJob takes the ladder
  // like build/written.ts does
  'film/film.ts': /resolveLook\(final, first\)\.cut\.skill < 0\.75;|writeJob\(p, l, resolveLook\(p, l\)\.cut\.skill, perMm\)/,
  // the films' sound and the music box's wrong notes: both are tables over the ladder itself (the card's middle skill)
  'sound/filmSound.ts': /resolveLook\(p, l\)\.cut\.skill\)\.sort/,
  // one crease or pucker keeps the hand's ladder value; sheet/pinch.ts takes the ladder
  'ui/viewport/pinchTool.ts': /const skill = layer \? effectiveLook\(p, layer\)\.cut\.skill : effectiveDefault\(p, 'skill'\);/,
  // fifty years: how fast it ages and how long it holds are tables with one entry per ladder level (timemachine/model.ts knots)
  'timemachine/maps.ts': /skill: look\.cut\.skill, fix:/,
  // whether it tears on its way off: tearOdds takes the ladder value (God-like never)
  'fx/tear.ts': /skill:\s*look\.cut\.skill\s*,/,
  // the 3D sheet's thickness: thicknessFor takes the ladder value (render/thickness.ts, beyondPhysicsScale)
  // the dull blade's lip and the drawn line round the template: the same calls as render/Renderer.ts above
  // kinks of the hands that cut it: a table over the ladder levels (raytrace/shape/grips.ts CRISP)
  'three/scene3d/build.ts': /crispOf\(look\.cut\.skill\)|thicknessFor\(paper, look\.cut\.skill,|bladeLip\('(punch|knife)', cut\.skill\)|skill:\s*look\.cut\.skill\s*,|this\.photo!\.rim\(look\.cut\.skill, d[,)]|this\.photo\?\.piece\(piece, \{ mm, skill: look\.cut\.skill,|cornerChance\(look\.cut\.skill,|LIFE\.piece\(piece, \{ mm, skill: look\.cut\.skill,|\$\{mm\}\|\$\{look\.cut\.skill\}\||foilLift\(relief, edge, look\.cut\.skill\)|\|foil \$\{look\.cut\.skill\} /,
  // (and how rough the edge of foil is: tables over the ladder levels, sheet/foilEdge.ts)
  // (and how often a corner is knocked: a table over the ladder levels, three/scene3d/corners.ts)
  // the grade of paper and glue: the materials table has one entry per ladder level (model/materials.ts)
  'model/look.ts': /const styleSkill = look\.cut\.skill;|applyMaterials\(look, look\.cut\.skill, styleSkill,/,
  // the task levels of the card maker are ladder values like the skill they stand in for: every reader of them
  // (handSkill, placingSkill, the overall level a task follows) passes the ladder on
  'model/tasks.ts': /look\.hands\?\.\[task\] \?\? look\.cut\.skill;|own \?\? levels\?\.placing \?\? look\.cut\.skill;|const overall = look\.cut\.skill;/,
  // the piece defaults only show, compare and store ladder values (the style's own skill for display; skip a no-op)
  'model/pieceDefaults.ts': /(\?\? s\.look\.cut\.skill;|d\.skill !== look\.cut\.skill)/,  // how far a piece's own tear strays from the card's: a table over the ladder levels (build/ownTear.ts STRAY)
  'build/ownTear.ts': /A = strayMm\(skill\)/,
  // finger marks on a glossy print and how flat it lies in a photo: a table over the ladder levels (raytrace/materials.ts printCoat)
  'raytrace/materials.ts': /printCoat\(p\.waveSlope, s\.piece!\.look\.cut\.skill,/,
  // a stiff print with a white border is cut cleaner from Weekend crafter up to Master: ladder levels compared (build/imageSources.ts)
  'build/imageSources.ts': /skill = ctx\.look\.cut\.skill;/,
  'model/wornCorners.ts': /wornChance\(look\.cut\.skill,/,  // how often a corner is worn: a table over the ladder levels (OFTEN)
};

describe('look.cut.skill read sites (ladder -> research)', () => {
  it('no raw cut.skill read outside cut/ (each converts with ladderToResearch / skillScales or passes the ladder on)', async () => {
    const fs = await nodeFs();
    const files = sources(fs);
    expect(files.length).toBeGreaterThan(50); // the walk found the sources
    const raw: string[] = [];
    let seen = 0;
    for (const f of files) {
      const lines = fs.readFileSync(`${SRC}/${f}`, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        const c = code(line);
        if (!/\bcut\.skill\b/.test(c)) return;
        seen++;
        if (/ladderToResearch\(|skillScales\(/.test(c)) return;
        if (LADDER_PASS_THROUGH[f]?.test(c)) return;
        raw.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(seen).toBeGreaterThanOrEqual(5); // Renderer u_skill + imperfections, shapes, paperFonts, the cutting mat
    expect(raw).toEqual([]);
  });

  it('the research-calibrated readers convert (Renderer u_skill, imperfections, snowflake snip size, mini tear)', async () => {
    const fs = await nodeFs();
    const read = (f: string) => fs.readFileSync(`${SRC}/${f}`, 'utf8');
    expect(read('render/Renderer.ts')).toMatch(/u_skill',\s*ladderToResearch\(cut\.skill\)/);
    expect(read('render/imperfections.ts')).toMatch(/const k = ladderToResearch\(i\.skill\)/);
    expect(read('build/shapes.ts')).toMatch(/ladderToResearch\(look\.cut\.skill\)/);
    expect(read('fonts/paperFonts.ts')).toMatch(/ladderToResearch\(look\.cut\.skill\)/);
    // research-era literals are ladder values now: no `skill: 0.7` / `skill: 1` left in these readers
    for (const f of ['render/Renderer.ts', 'fonts/paperFonts.ts', 'fonts/preview.ts']) expect(read(f), f).not.toMatch(/\bskill:\s*(0?\.7|1)\b/);
  });

  it('every style keeps its pre-ladder cut look once converted (kindergarten: Kindergarten on purpose)', () => {
    // research index each reader sees at HEAD e5443d1 (look.cut.skill was a research value then)
    const HEAD: Record<string, number> = {
      diorama: 0.88, cartoon: 0.7, zine: 0.55, scrapbook: 0.8, victorian: 1, rustic: 0.6, matisse: 0.9, silhouette: 0.97, tissue: 0.7,
    };
    for (const id of STYLE_IDS) {
      const r = ladderToResearch(getStyle(id).look.cut.skill);
      if (id in HEAD) expect(r, id).toBeCloseTo(HEAD[id], 2);
    }
    expect(ladderToResearch(STYLE_SKILL.kindergarten)).toBe(0.25); // was .12: the named level, deliberate
    expect(ladderToResearch(STYLE_SKILL.cutglue)).toBe(0.75); // Weekend crafter
    expect(ladderToResearch(getStyle('scrapbook').lookByKind?.shape?.cut?.skill ?? NaN)).toBeCloseTo(0.85, 2);
    expect(ladderToResearch(getStyle('rustic').lookByKind?.shape?.cut?.skill ?? NaN)).toBeCloseTo(0.72, 2);
  });
});
