/** Experiment, behind `?theatre=1`: one button that turns the open card into a toy theatre. Without the switch: nothing. */
import { useStore } from '../state/store';

export function installTheatre(): () => void {
  if (new URLSearchParams(window.location.search).get('theatre') !== '1') return () => {};
  const b = document.createElement('button');
  b.dataset.testid = 'theatre-button';
  b.textContent = 'Put on a show';
  b.style.cssText = 'position:fixed;left:50%;bottom:44px;transform:translateX(-50%) rotate(-1deg);z-index:60;font:700 17px system-ui;padding:11px 26px;border:0;border-radius:3px;background:#b0202b;color:#fff6e6;box-shadow:0 4px 0 #6d141b,0 8px 16px rgba(0,0,0,.35);cursor:pointer';
  b.onclick = () => {
    const project = useStore.getState().project;
    void import('./show').then((m) => m.putOnShow(project));
  };
  document.body.append(b);
  return () => b.remove();
}
