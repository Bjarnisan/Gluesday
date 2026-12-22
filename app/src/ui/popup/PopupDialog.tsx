/**
 * The pop-up card: the pieces of the card stand up when it opens. A live picture of it that can be shut and opened, which
 * pieces stand (and why the others do not), and the sheets to build it from. Loaded when it is asked for.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultSheet } from '../../export/choices';
import { SHEETS, type SheetId } from '../../export/fold';
import { makePdfDoc } from '../../export/pdf';
import { download, safeName } from '../../export/run';
import { cardParts, faces, unitArt, unitsFor, type CardParts } from '../../popup/collect';
import { drawPages, pdfSheets } from '../../popup/draw';
import { drawPopup, type PopupArt, type UnitArt } from '../../popup/preview';
import { planSheets } from '../../popup/sheets';
import { never, solve, WHY, type Solution } from '../../popup/solver';
import { useStore } from '../../state/store';
import { printSheets } from '../menus/printCard';
import { Button, ChoiceChips, Dialog, Slider, Spinner, Toggle } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import './popup.css';

const VIEW = { w: 760, h: 720 };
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

export default function PopupDialog() {
  const close = useStore((s) => s.closeDialog);
  const project = useStore((s) => s.project);
  const [parts, setParts] = useState<CardParts | null>(null);
  const [art, setArt] = useState<{ art: PopupArt; solution: Solution } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(1);
  const [sheet, setSheet] = useState<SheetId>(defaultSheet);
  const [busy, setBusy] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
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
  }, [project.id, project.layers, project.background, project.groups, project.pieceDefaults]);

  const stand = project.popup?.stand;
  const made = useMemo(() => {
    if (!parts) return null;
    const units = unitsFor(parts, stand ?? {});
    return { units, solution: solve(units.map((u) => u.piece), parts.W, parts.H) };
  }, [parts, stand]);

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
      const f = await faces(parts, new Set(standing.flatMap((u) => u.members)));
      if (alive) setArt({ art: { ...f, units: list }, solution });
    })().catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => void (alive = false);
  }, [parts, made]);

  const young = !!parts && parts.skill < VERY_YOUNG;
  const wrong = young && art?.solution.layers.length ? art.solution.layers.reduce((a, b) => (b.piece.h > a.piece.h ? b : a)).piece.id : null;

  useEffect(() => {
    const c = canvas.current;
    if (!c || !art) return;
    drawPopup(c.getContext('2d')!, c.width, c.height, art.solution, art.art, { theta: (open * Math.PI) / 2, wrong });
  }, [art, open, wrong]);

  const names = (id: string) => made?.units.find((u) => u.id === id)?.members.map((m) => parts!.names.get(m)!)[0] ?? 'piece';

  const sheets = async (how: 'print' | 'save') => {
    if (!art) return;
    setBusy('Laying out the sheets…');
    try {
      const plan = planSheets(art.solution, new Map(art.solution.layers.map((l) => [l.piece.id, names(l.piece.id)])), sheet);
      const pages = drawPages(plan, sheet, { solution: art.solution, art: art.art });
      const pdf = await pdfSheets(pages, sheet);
      const title = `${safeName(project.name)} - pop-up`;
      if (how === 'print') await printSheets(pdf, title);
      else {
        const url = URL.createObjectURL(new Blob([makePdfDoc(pdf)], { type: 'application/pdf' }));
        download(url, `${title}.pdf`);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      useStore.getState().setUi({ status: `${pages.length} sheets ${how === 'print' ? 'sent to the print window' : 'saved'}` });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const up = made?.solution.layers ?? [];
  const listed = made ? [...made.units].sort((a, b) => b.piece.z - a.piece.z) : [];
  const fits = art && art.solution === made?.solution;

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
          <Button variant="primary" size="lg" onClick={() => void sheets('print')} disabled={!fits || !up.length || !!busy}>
            Print the sheets…
          </Button>
        </>
      }
    >
      <LevelScope id="dialog:popup" title="Pop-up card" level="simple" chip="none">
        <div className="popup">
          <div className="popup-view">
            <canvas ref={canvas} width={VIEW.w} height={VIEW.h} role="img" aria-label="The pop-up card" />
            {!art && !error && <Spinner label="Cutting out the pieces…" />}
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
                    ? `Your picture is the back wall. ${up.length === 1 ? 'One piece stands in front of it and folds flat' : `${up.length} pieces stand in front of it and fold flat`} when the card shuts.`
                    : 'Nothing stands yet. A pop-up needs a piece or two that is not too large, such as a shape or a cut-out picture.'}
              </p>
              {wrong && <p className="popup-slip">Oh dear: {names(wrong)} was glued to the wrong page and hangs upside down. (The sheets are right.)</p>}
              <ul className="popup-pieces">
                {listed.map((u) => {
                  const layer = up.find((l) => l.piece.id === u.id);
                  const why = made!.solution.flat.find((f) => f.id === u.id)?.why;
                  const name = names(u.id);
                  return (
                    <li key={u.id}>
                      <Toggle label={u.members.length > 1 ? `${name} (with ${u.members.length - 1} on it)` : name} checked={!!layer} disabled={!layer && !!never(u.piece, parts!.W, parts!.H)} onChange={(v) => set(u.id, v, name)} />
                      <span className="popup-why">{layer ? `Stands ${Math.round(layer.piece.h)} mm tall, ${Math.round(layer.a)} mm in front of the wall.` : why ? WHY[why] : ''}</span>
                    </li>
                  );
                })}
              </ul>
              {parts?.extras && <p className="pk-dlg-hint">Tape, glitter, buttons and handwriting stay on the back wall. Add the real things by hand.</p>}
              {parts && (
                <p className="pk-dlg-hint">
                  Built, it is {Math.round(parts.W)} × {Math.round(parts.H)} mm shut and opens to a right angle. Use card of 160 to 220 g/m².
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
