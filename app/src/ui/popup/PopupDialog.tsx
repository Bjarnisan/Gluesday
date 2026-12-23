/**
 * The pop-up card: the pieces of the card stand up when it opens. A live 3D picture of it that can be shut and opened,
 * which pieces stand (and why the others do not), and the sheets to build it from. Loaded when it is asked for.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultSheet } from '../../export/choices';
import { SHEETS, type SheetId } from '../../export/fold';
import { makePdfDoc } from '../../export/pdf';
import { download, safeName } from '../../export/run';
import { hasMechanism } from '../../mech/tag';
import { pageLabel } from '../../model/pages';
import { cardParts, covers, faces, movedLayers, solveCard, stripColors, unitArt, type CardParts } from '../../popup/collect';
import { drawPages, pdfSheets, type PopupArt, type UnitArt } from '../../popup/draw';
import type { ScenePlan } from '../../popup/scene';
import { planSheets } from '../../popup/sheets';
import { never, WHY, type Solution } from '../../popup/solver';
import { usePopupOpen } from '../../popup/left';
import { useStore } from '../../state/store';
import { printSheets } from '../menus/printCard';
import { Button, ChoiceChips, Dialog, Slider, Spinner, Toggle } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { PopupView, type ViewHandle } from './PopupView';
import './popup.css';

/** Below this the maker is very young, and on screen something ends up in the wrong place. */
const VERY_YOUNG = 0.125;

const set = (id: string, stands: boolean, name: string) =>
  useStore.getState().updateProject(
    (d) => {
      d.popup ??= { v: 1, stand: {} };
      d.popup.stand[id] = stands;
    },
    { label: stands ? `Stand ${name} up` : `Keep ${name} flat` },
  );

interface Made {
  solution: Solution;
  art: PopupArt;
  colors: Map<string, [number, number, number]>;
  plan: ScenePlan;
}

export default function PopupDialog() {
  const close = useStore((s) => s.closeDialog);
  const project = useStore((s) => s.project);
  const [parts, setParts] = useState<CardParts | null>(null);
  const [art, setArt] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = usePopupOpen((s) => s.open), setOpen = (v: number) => usePopupOpen.setState({ open: v });
  const [sheet, setSheet] = useState<SheetId>(defaultSheet);
  const [busy, setBusy] = useState<string | null>(null);
  const view = useRef<ViewHandle | null>(null);
  const unitCache = useRef(new Map<string, UnitArt>());

  // the card's pieces: read again when the card changes, not when a piece is stood up or laid down
  useEffect(() => {
    let alive = true;
    unitCache.current.clear();
    cardParts(project).then(
      (p) => alive && (setParts(p), setError(null)),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => void (alive = false);
  }, [project.id, project.layers, project.background, project.groups, project.pieceDefaults, project.opening, project.finish]);

  const stand = project.popup?.stand;
  const made = useMemo(() => (parts ? solveCard(parts, stand ?? {}) : null), [parts, stand]);

  const young = !!parts && parts.skill < VERY_YOUNG;

  useEffect(() => {
    if (!parts || !made) return;
    let alive = true;
    const { units, solution } = made;
    const standing = units.filter((u) => solution.layers.some((l) => l.piece.id === u.id));
    (async () => {
      const list = new Map<string, UnitArt>();
      for (const u of standing) {
        const key = u.members.join();
        let a = unitCache.current.get(key);
        if (!a) unitCache.current.set(key, (a = unitArt(parts, u)));
        list.set(u.id, a);
      }
      const moved = movedLayers(units, solution);
      const f = await faces(parts, new Set(standing.flatMap((u) => u.members)), moved);
      // (a strip glued on the front of a piece ends in that piece's picture)
      const patches = new Map<string, ImageBitmap>();
      for (const id of new Set(solution.layers.flatMap((l) => l.struts.flatMap((t) => (t.back ? [t.back] : []))))) patches.set(id, await createImageBitmap(list.get(id)!.img as OffscreenCanvas));
      const cover = await covers(parts);
      const colors = stripColors(f.wall, solution, list);
      const wrong = young && solution.layers.length ? solution.layers.reduce((a, b) => (b.piece.h > a.piece.h ? b : a)).piece.id : null;
      const plan: ScenePlan = { solution, units, moved, art: { colors, patches, cover: cover as ScenePlan['art']['cover'] }, wrong };
      if (alive) setArt({ solution, art: { ...f, units: list, cover }, colors, plan });
    })().catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => void (alive = false);
  }, [parts, made, young]);

  const names = (id: string) => made?.units.find((u) => u.id === id)?.members.map((m) => parts!.names.get(m)!)[0] ?? 'piece';
  const fits = !!art && art.solution === made?.solution;
  const outside = !!parts?.cover;

  const sheets = async (how: 'print' | 'outside' | 'save') => {
    if (!art) return;
    setBusy('Laying out the sheets…');
    try {
      const plan = planSheets(art.solution, new Map(art.solution.layers.map((l) => [l.piece.id, names(l.piece.id)])), sheet, {
        colors: art.colors,
        cover: { front: !!art.art.cover?.front, back: !!art.art.cover?.back },
      });
      const picture = how === 'outside' ? null : await view.current?.snapshot();
      const all = drawPages(plan, sheet, { solution: art.solution, art: art.art, view: picture ?? undefined });
      const pages = how === 'save' ? all : all.filter((_, i) => !!plan.pages[i].outside === (how === 'outside'));
      const pdf = await pdfSheets(pages, sheet);
      const title = `${safeName(project.name)} - pop-up`;
      if (how !== 'save') await printSheets(pdf, title);
      else {
        const url = URL.createObjectURL(new Blob([makePdfDoc(pdf)], { type: 'application/pdf' }));
        download(url, `${title}.pdf`);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      useStore.getState().setUi({ status: `${pages.length} sheets ${how === 'save' ? 'saved' : 'sent to the print window'}` });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const up = made?.solution.layers ?? [];
  const listed = made ? [...made.units].sort((a, b) => b.piece.z - a.piece.z) : [];
  const wall = parts?.page && project.opening ? `The inside of your card (${pageLabel(parts.page, project.opening.fold).toLowerCase()})` : 'Your picture';

  return (
    <Dialog
      title="Pop-up card"
      icon="export"
      onClose={close}
      width={880}
      footer={
        <>
          {busy && <Spinner label={busy} />}
          <Button variant="plain" onClick={close}>
            Close
          </Button>
          <Button onClick={() => void sheets('save')} disabled={!fits || !up.length || !!busy}>
            Save the sheets (PDF)
          </Button>
          {outside && (
            <Button onClick={() => void sheets('outside')} disabled={!fits || !up.length || !!busy}>
              Then print the outside…
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={() => void sheets('print')} disabled={!fits || !up.length || !!busy}>
            Print the sheets…
          </Button>
        </>
      }
    >
      <LevelScope id="dialog:popup" title="Pop-up card" level="simple" chip="none">
        <div className="popup">
          <div className="popup-view">
            {parts && <PopupView plain={parts.view} plan={art?.plan ?? null} open={open} handle={view} />}
            {!parts && !error && <Spinner label="Cutting out the pieces…" />}
            <Setting level="simple">
              <Slider label="How far open" value={open} min={0} max={1} step={0.01} onChange={setOpen} fx="rotation" ends={['Shut', 'Open']} format={(v) => `${Math.round(v * 90)}°`} />
            </Setting>
          </div>
          <div className="popup-side">
            <Setting level="simple">
              <p className="pk-dlg-hint">
                {!made
                  ? ''
                  : up.length
                    ? `${wall} is the back wall. ${up.length === 1 ? 'One piece stands in front of it and folds flat' : `${up.length} pieces stand in front of it and fold flat`} when the card shuts.`
                    : 'Nothing stands yet. A pop-up needs a piece or two that is not too large, such as a shape or a cut-out picture.'}
              </p>
              {art?.plan.wrong && <p className="popup-slip">Oh dear: {names(art.plan.wrong)} was glued to the wrong page and hangs upside down. (The sheets are right.)</p>}
              {up.some((l) => l.covers) && <p className="pk-dlg-hint">A paper strip crosses some decoration on the back wall: there was no other place for it.</p>}
              <ul className="popup-pieces">
                {listed.map((u) => {
                  const layer = up.find((l) => l.piece.id === u.id);
                  const why = made!.solution.flat.find((f) => f.id === u.id)?.why;
                  const name = names(u.id);
                  const own = parts!.view.layers.find((l) => l.id === u.members[0])?.moves?.id;
                  const more = u.members.slice(1).filter((id) => !own || parts!.view.layers.find((l) => l.id === id)?.moves?.id !== own).length;
                  return (
                    <li key={u.id}>
                      <Toggle label={more ? `${name} (with ${more} on it)` : name} checked={!!layer} disabled={!layer && !!never(u.piece, parts!.W, parts!.H)} onChange={(v) => set(u.id, v, name)} />
                      <span className="popup-why">{layer ? `Stands ${Math.round(layer.piece.h)} mm tall, ${Math.round(layer.a)} mm in front of the wall.` : made!.solution.moved.some((m) => m.id === u.id) ? 'It lies on the floor in front, where no standing piece hides it.' : why ? WHY[why] : ''}</span>
                    </li>
                  );
                })}
              </ul>
              {parts && hasMechanism(parts.view.layers) && <p className="pk-dlg-hint">Doors, strips and arms do not move on a pop-up card. They are printed as they lie now. Add their pins, eyes and string by hand.</p>}
              {parts?.extras && <p className="pk-dlg-hint">Tape, glitter, buttons and handwriting stay on the back wall. Add the real things by hand.</p>}
              {parts && (
                <p className="pk-dlg-hint">
                  Built, it is {Math.round(parts.W)} × {Math.round(parts.H)} mm shut and opens to a right angle. Use card of 160 to 220 g/m².
                  {outside ? ' The front of your card goes on the outside, printed as a second pass.' : ''}
                </p>
              )}
              <div className="pk-field-label pk-np-label">Paper in the printer</div>
              <ChoiceChips<SheetId> ariaLabel="Paper in the printer" value={sheet} onChange={setSheet} columns={2} options={(Object.keys(SHEETS) as SheetId[]).map((v) => ({ value: v, label: SHEETS[v].name }))} />
              {error && (
                <p className="pk-dlg-error" role="alert">
                  {error}
                </p>
              )}
            </Setting>
          </div>
        </div>
      </LevelScope>
    </Dialog>
  );
}
