/** EXPERIMENT (sound of paper): the page sound.html. Sound is off until its switch is on. */
import { LEVELS, SOUNDS } from './catalogue';
import { SoundPlayer } from './player';
import { tune } from './tune';

const player = new SoundPlayer();
const table = document.getElementById('sounds')!;
const state = document.getElementById('state')!;
const say = (): void => void (state.textContent = !player.enabled ? 'Sound is off: switch it on first.' : player.muted ? 'Muted.' : 'Sound is on.');

(document.getElementById('on') as HTMLInputElement).addEventListener('change', (e) => void player.enable((e.target as HTMLInputElement).checked).then(say));
(document.getElementById('mute') as HTMLInputElement).addEventListener('change', (e) => (player.mute((e.target as HTMLInputElement).checked), say()));
say();

const row = (name: string, play: (skill: number) => void): void => {
  const tr = table.appendChild(document.createElement('tr'));
  tr.appendChild(document.createElement('th')).textContent = name;
  for (const l of LEVELS) {
    const b = tr.appendChild(document.createElement('td')).appendChild(document.createElement('button'));
    b.textContent = 'Play';
    b.setAttribute('aria-label', `${name}, ${l.name}`);
    b.onclick = () => (say(), play(l.skill));
  }
};
let takes = 0;
// (a new seed each press: no two snips alike)
for (const s of SOUNDS) row(s.name, (skill) => player.play({ kind: s.kind, pan: 0, p: { ...s.params(skill), seed: s.params(skill).seed + takes++ } }));
row('The card plays its tune', (skill) => {
  const t = tune(skill);
  player.playAll(t.events, t.seconds);
});
