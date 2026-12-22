/** Export the card to PNG/JPEG (1× = card DPI, 2× = double). OWNER: UI theme agent. */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { exportSize } from '../../render/capture/caps';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Field, Slider, Spinner, StickyNote, TextInput } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import './dialogs.css';

type Fmt = 'png' | 'jpeg';
type Scale = '1' | '2';

function safeName(s: string): string {
  return s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';
}

async function toJpeg(png: Blob, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(png);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return c.convertToBlob({ type: 'image/jpeg', quality });
}

function fmtBytes(n: number): string {
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  return `${Math.round(n / 1e3)} kB`;
}

/** What the hidden settings of the Export dialog are set to, in one line. `quality` is null for a PNG. */
export function exportRecap(o: { w: number; h: number; inches: string; double: boolean; quality: number | null }): string {
  return `${o.w} × ${o.h} px${o.double ? ' (double size)' : ''}, prints at ${o.inches}${o.quality == null ? '' : `, JPEG quality ${Math.round(o.quality * 100)}%`}`;
}

export function ExportDialog() {
  const close = useStore((s) => s.closeDialog);
  const project = useStore((s) => s.project);
  const [name, setName] = useState(safeName(project.name));
  const [fmt, setFmt] = useState<Fmt>('png');
  const [scale, setScale] = useState<Scale>('1');
  const [quality, setQuality] = useState(0.92);
  const [stage, setStage] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; file: string; size: number; w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  // a changed setting makes the last "Saved …" note stale: drop it, so the button says "Export …" again
  useEffect(() => setResult(null), [fmt, scale, quality, name]);

  const { widthPx, heightPx, dpi } = project.canvas;
  const k = scale === '2' ? 2 : 1;
  // [A3] the exported picture is the capture's frame (with the table around the card when it is shown)
  const out1 = exportSize(project, 1);
  const out2 = exportSize(project, 2);
  const { w: outW, h: outH } = k === 2 ? out2 : out1;
  const inches = `${(out1.w / dpi).toFixed(1)} × ${(out1.h / dpi).toFixed(1)} in`;
  const longPx = Math.max(out1.w, out1.h);

  // small preview of what will be exported
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { engine } = await import('../../engine/Engine');
        const blob = await engine.exportPng(Math.min(1, 420 / longPx));
        if (!alive) return;
        const u = URL.createObjectURL(blob);
        urls.current.push(u);
        setPreview(u);
      } catch {
        if (alive) setPreview('');
      }
    })();
    return () => {
      alive = false;
    };
  }, [widthPx, heightPx, longPx]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const doExport = async () => {
    setError(null);
    setResult(null);
    try {
      setStage('Gluing everything down…');
      const { engine } = await import('../../engine/Engine');
      await new Promise((r) => setTimeout(r, 30));
      let blob = await engine.exportPng(k);
      if (fmt === 'jpeg') {
        setStage('Pressing it into a JPEG…');
        blob = await toJpeg(blob, quality);
      }
      setStage('Handing it over…');
      const file = `${safeName(name)}.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      const a = document.createElement('a');
      a.href = url;
      a.download = file;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setResult({ url, file, size: blob.size, w: outW, h: outH });
      useStore.getState().setUi({ status: `Exported ${file} (${outW}×${outH}, ${fmtBytes(blob.size)})` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      useStore.getState().setUi({ status: `Export failed: ${msg}` });
    } finally {
      setStage(null);
    }
  };

  return (
    <Dialog
      title="Export image"
      icon="export"
      onClose={close}
      width={760}
      footer={
        <>
          {stage && <Spinner label={stage} />}
          <DialogCloseButton variant="plain">{result ? 'Done' : 'Cancel'}</DialogCloseButton>
          <Button variant="primary" icon="download" size="lg" onClick={() => void doExport()} disabled={!!stage}>
            {result ? 'Export again' : `Export ${fmt.toUpperCase()}`}
          </Button>
        </>
      }
    >
      <div className="pk-export">
        <div className="pk-export-preview">
          <div className="pk-export-photo">
            {preview ? <img src={preview} alt="Card preview" /> : preview === '' ? <span className="pk-dlg-hint">Preview not available</span> : <Spinner label="Developing preview…" />}
          </div>
        </div>
        <div className="pk-export-form">
          {/* Simple: name, format, Export. Size and JPEG quality sit behind one chip that is there for both formats (the row under
              your hand never turns into something else); the recap says what they are set to, so nothing hidden is a surprise */}
          <LevelScope id="dialog:export" title="Export" level="simple" contains="picture size, JPEG quality" recap={exportRecap({ w: outW, h: outH, inches, double: scale === '2', quality: fmt === 'jpeg' ? quality : null })}>
          <Setting level="simple">
          <Field label="File name">
            <TextInput value={name} onChange={setName} onEnter={() => void doExport()} maxLength={100} autoFocus ariaLabel="File name" />
          </Field>
          </Setting>
          <Setting level="simple">
          <div className="pk-field-label pk-np-label">Format</div>
          <ChoiceChips<Fmt>
            value={fmt}
            onChange={setFmt}
            columns={2}
            options={[
              { value: 'png', label: 'PNG · lossless', icon: 'image', hint: 'Best quality, larger file — good for printing' },
              { value: 'jpeg', label: 'JPEG · small', icon: 'camera', hint: 'Smaller file — good for sending by message or e-mail' },
            ]}
          />
          <p className="pk-dlg-hint">{fmt === 'png' ? 'Best quality, keeps every paper fibre. To print on your own printer, use File ▸ Print… instead.' : 'Much smaller file — good for sending by message or e-mail.'}</p>
          </Setting>
          <Setting level="more">
            <Slider label="JPEG quality" fx="jpeg" value={quality} min={0.6} max={1} step={0.01} onChange={setQuality} format={(v) => `${Math.round(v * 100)}%`} ends={['Smaller file', 'Sharper']} disabled={fmt !== 'jpeg'} hint={fmt === 'jpeg' ? undefined : 'Only for JPEG: a PNG keeps everything'} />
          </Setting>
          <Setting level="more">
          <div className="pk-field-label pk-np-label">Size</div>
          <ChoiceChips<Scale>
            value={scale}
            onChange={setScale}
            columns={2}
            options={[
              { value: '1', label: `1× · ${dpi} dpi`, hint: `${out1.w} × ${out1.h} px` },
              { value: '2', label: `2× · ${dpi * 2} dpi`, hint: `${out2.w} × ${out2.h} px — extra crisp, slower` },
            ]}
          />
          <p className="pk-dlg-hint">
            {outW} × {outH} px · prints at {inches}
            {scale === '2' ? ' — extra crisp, takes a little longer' : ''}
          </p>
          </Setting>
          </LevelScope>
          {result && (
            <StickyNote seed="export-done" color="#d9f2c4">
              Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
              <a href={result.url} download={result.file}>
                Download again
              </a>
            </StickyNote>
          )}
          {error && <p className="pk-dlg-error">Export failed: {error}</p>}
        </div>
      </div>
    </Dialog>
  );
}
