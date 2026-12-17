/**
 * Project picture library (imported photos + AI-generated prints) shown as little prints.
 * Actions: cut out (cutting mat), use as card background, remove. OWNER: AI frontend agent.
 */
import { useState } from 'react';
import { useStore } from '../../state/store';
import { Button, IconButton, Panel, Spinner } from '../kit';
import { hasAsset } from '../../assets/assetStore';
import type { AssetMeta } from '../../model/types';
import { openCuttingMat, openGenerate } from './actions';
import { filesFromDataTransfer, importImages, layersUsing, pickImageFiles, pictureAssets, useThumb } from './sources';
import { removePictureAsset, setCardBackground } from './assetActions';
import { useAiStatus } from './useAiStatus';
import './ai.css';

export function AssetsPanel() {
  const project = useStore((s) => s.project);
  const pics = pictureAssets(project);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const ai = useAiStatus();

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const { metas, errors } = await importImages(files);
      if (errors.length) setMsg(errors.join(' '));
      if (metas.length === 1) openCuttingMat({ assetId: metas[0].id });
      else if (metas.length > 1) setMsg(`Imported ${metas.length} photos. Click “Cut out” on one to start.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Pictures"
      className={drop ? 'as-drop' : ''}
      actions={busy ? <Spinner /> : undefined}
    >
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDrop(true);
          }
        }}
        onDragLeave={() => setDrop(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrop(false);
          void doImport(filesFromDataTransfer(e.dataTransfer));
        }}
      >
        <div className="as-actions">
          <Button size="sm" variant="primary" icon="open" onClick={async () => void doImport(await pickImageFiles(true))}>
            Import photos
          </Button>
          <Button size="sm" icon="sparkle" onClick={() => openGenerate()}>
            Generate with AI
          </Button>
        </div>
        {msg && <div className="as-confirm">{msg}</div>}
        {pics.length === 0 ? (
          <div className="as-empty">
            No pictures yet. Import photos (or drop them here), or let the AI make some Christmas bits to cut out.
          </div>
        ) : (
          <div className="as-grid">
            {pics.map((a) => (
              <AssetItem key={a.id} meta={a} usedBy={layersUsing(project, a.id).length} isBackground={project.background.imageAssetId === a.id} />
            ))}
          </div>
        )}
        <div className="as-status" title={ai.message}>
          <span className={`cm-ai ${ai.state === 'online' ? 'is-on' : ai.state === 'offline' ? 'is-off' : 'is-wait'}`} style={{ display: 'inline-flex' }}>
            <span className="cm-dot" />
          </span>
          {ai.state === 'online' ? ai.message : ai.state === 'offline' ? "AI helper not running (start.bat) — import & cut still work" : 'Checking the AI helper…'}
        </div>
      </div>
    </Panel>
  );
}

function AssetItem(props: { meta: AssetMeta; usedBy: number; isBackground: boolean }) {
  const { meta, usedBy, isBackground } = props;
  const url = useThumb(meta.id, 260);
  const [confirm, setConfirm] = useState(false);
  const loaded = hasAsset(meta.id);
  return (
    <div className="as-item" title={meta.prompt ? `AI prompt: ${meta.prompt}` : meta.name}>
      <button type="button" className="as-img" onClick={() => loaded && openCuttingMat({ assetId: meta.id })} disabled={!loaded} aria-label={`Cut out ${meta.name}`}>
        {url ? <img src={url} alt="" draggable={false} /> : loaded ? <Spinner /> : <span className="as-empty">missing</span>}
      </button>
      <span className="as-kind">{meta.kind === 'generated' ? '✦ AI' : 'photo'}</span>
      <div className="as-name">{meta.name.replace(/\.(png|jpe?g|webp)$/i, '')}</div>
      <div className="as-meta">
        <span>
          {meta.width}×{meta.height}
        </span>
        <span>{isBackground ? 'background' : usedBy ? `${usedBy} cut-out${usedBy > 1 ? 's' : ''}` : 'unused'}</span>
      </div>
      {confirm ? (
        <div className="as-confirm">
          {usedBy ? `Also deletes ${usedBy} cut-out${usedBy > 1 ? 's' : ''} on the card.` : 'Remove this picture?'}
          <div className="as-btns">
            <Button size="sm" variant="danger" onClick={() => removePictureAsset(meta.id, true)}>
              Remove
            </Button>
            <Button size="sm" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </div>
        </div>
      ) : (
        <div className="as-btns">
          <Button size="sm" variant="primary" icon="scissors" onClick={() => openCuttingMat({ assetId: meta.id })} disabled={!loaded}>
            Cut out
          </Button>
          <span className="as-icons">
            <IconButton
              icon={isBackground ? 'close' : 'image'}
              size="sm"
              active={isBackground}
              label={isBackground ? 'Stop printing it as the card background' : 'Print it full-bleed as the card background'}
              onClick={() => setCardBackground(isBackground ? null : meta.id)}
            />
            <IconButton icon="trash" size="sm" variant="plain" label="Remove from the project" onClick={() => setConfirm(true)} />
          </span>
        </div>
      )}
    </div>
  );
}
