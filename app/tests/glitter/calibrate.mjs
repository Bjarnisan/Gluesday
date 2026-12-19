// Retention calibration table (docs/GLITTER.md 1.6): loose flakes left on a bare-ish card after one Normal blow,
// as a percentage of the loose flakes after the pour, mean of 8 seeds, per skill level.
//   cd app; node --no-warnings --import ./tests/glitter/register.mjs tests/glitter/calibrate.mjs
import { glueField, coverPour, blow, cloneDeposit, depositCounts } from './common.mjs';

const bands = [
  ['Daycare', 0, 8, 15],
  ['Kindergarten', 0.25, 4, 8],
  ['Weekend crafter', 0.5, 1, 3],
  ['Master paper artist', 0.75, 0.3, 1],
  ['God-like', 1, 0.05, 0.3],
];
const field = glueField();
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const pours = seeds.map((s) => coverPour(field, s).deposit);
let prev = Infinity;
let bad = 0;
console.log('level                 mean %   min..max %      band %         verdict');
for (const [name, lvl, lo, hi] of bands) {
  const rs = pours.map((d, k) => {
    const b = blow(cloneDeposit(d), field, 100 + k, lvl);
    return (depositCounts(b.deposit).loose / depositCounts(d).loose) * 100;
  });
  const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
  const inBand = mean >= lo && mean <= hi;
  const within2 = mean >= lo * 0.5 && mean <= hi * 2;
  const mono = mean < prev;
  prev = mean;
  if (!within2 || !mono) bad++;
  console.log(`${name.padEnd(20)} ${mean.toFixed(2).padStart(7)}   ${Math.min(...rs).toFixed(2)}..${Math.max(...rs).toFixed(2)}`.padEnd(52) + `${lo}-${hi}`.padEnd(14) + (inBand ? 'in band' : within2 ? 'outside band, within x0.5-x2' : 'FAIL') + (mono ? '' : '  NOT MONOTONE'));
}
process.exit(bad ? 1 : 0);
