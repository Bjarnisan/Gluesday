/** Who plays: each thing on the card with its picture and its part. The program suggests; a change is kept with the card. */
import { useEffect, useMemo, useState } from 'react';
import type { CastRole } from '../../model/show';
import { useStore } from '../../state/store';
import { Select, Spinner } from '../../ui/kit';
import { suggest } from '../cast';
import type { Card, Player } from '../parts';
import { cardOf } from '../show';
import './show.css';

const PART: Record<CastRole, string> = { hero: 'The hero', actor: 'Also acts', scenery: 'Scenery', out: 'Stays out' };

export function setPart(id: string, role: CastRole): void {
  useStore.getState().updateProject(
    (d) => {
      const cast = { ...d.show?.cast };
      // (only one can be the hero)
      if (role === 'hero') for (const k of Object.keys(cast)) if (cast[k] === 'hero') delete cast[k];
      cast[id] = role;
      d.show = { v: 1, cast };
    },
    { label: 'Cast of the show' },
  );
}

const thumb = (p: Player): string => {
  const k = Math.min(1, 96 / Math.max(p.image.width, p.image.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(p.image.width * k));
  c.height = Math.max(1, Math.round(p.image.height * k));
  c.getContext('2d')!.drawImage(p.image, 0, 0, c.width, c.height);
  return c.toDataURL();
};

export function CastList({ disabled }: { disabled?: boolean }) {
  const project = useStore((s) => s.project);
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState<string | null>(null);
  // a change of who plays does not read the card again (show.ts keeps what it read)
  useEffect(() => {
    let gone = false;
    cardOf(project).then(
      (c) => !gone && setCard(c),
      (e: unknown) => !gone && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => void (gone = true);
  }, [project]);
  const rows = useMemo(() => (card ? [...card.players, ...card.greetings].map((p) => ({ p, src: thumb(p) })) : []), [card]);
  if (error) return <p className="pk-dlg-error">The card could not be read: {error}</p>;
  if (!card) return <Spinner label="Looking who is on the card…" />;
  const cast = suggest(card.units, project.show);
  if (!rows.length) return <p className="pk-dlg-hint">Nothing on the card can walk about yet. The theatre still has its curtain, its scenery and its greeting.</p>;
  return (
    <ul className="show-cast" aria-label="Who plays">
      {rows.map(({ p, src }) => {
        const words = p.unit.kind === 'greeting';
        const name = p.unit.name.replace(/\s+/g, ' ').slice(0, 30) || 'A piece';
        const options = words ? [{ value: 'scenery' as CastRole, label: 'At the end' }, { value: 'out' as CastRole, label: 'Stays out' }] : (Object.keys(PART) as CastRole[]).map((r) => ({ value: r, label: PART[r] }));
        return (
          <li key={p.unit.id}>
            <img src={src} alt="" />
            <span>{name}</span>
            <Select<CastRole> hint={`Part of ${name}`} value={cast[p.unit.id]} options={options} onChange={(r) => setPart(p.unit.id, r)} disabled={disabled} />
          </li>
        );
      })}
    </ul>
  );
}
