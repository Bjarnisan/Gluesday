/**
 * Project picture library (imported photos + AI-generated prints) shown as little prints.
 * Actions: cut out (cutting mat), use as card background, remove. OWNER: AI frontend agent.
 */
import { useState } from 'react';
import { useStore } from '../../state/store';
import { Button, IconButton, Panel, PrintButton, Spinner, StickyNote } from '../kit';
import { hasAsset } from '../../assets/assetStore';
import type { AssetMeta } from '../../model/types';
import { openCuttingMat, openGenerate } from './actions';
import { filesFromDataTransfer, importImages, layersUsing, pickImageFiles, pictureAssets, useThumb } from './sources';
import { aiMaskOf, removePictureAsset, setCardBackground } from './assetActions';
import { isWarming } from '../../ai/status';
import { useAiStatus } from './useAiStatus';
import { LevelRoot } from '../level/LevelRoot';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import './ai.css';

export function AssetsPanel() {
  const project = useStore((s) => s.project);
  const pics = pictureAssets(project);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const ai = useAiStatus();
  const warming = isWarming(ai.health);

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
      <LevelRoot id="assets">
      {/* Simple interface (UI-79, UI-86): every control of this tab is basic (import, AI picture, the pictures, the AI status) */}
      <LevelScope id="assets:pictures" title="Pictures" level="simple" chip="none">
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
        {/* two equal columns that never wrap: short labels, full text in the tooltip */}
        <Setting level="simple">
        <div className="as-actions">
          <Button size="sm" variant="primary" icon="open" onClick={async () => void doImport(await pickImageFiles(true))} title="Import photos from your computer (or drop them on this panel)">
            Import
          </Button>
          <Button size="sm" icon="sparkle" onClick={() => openGenerate()} title="Make a picture with the local AI (to cut out or as card background)">
            AI picture
          </Button>
        </div>
        </Setting>
        {msg && <div className="as-confirm">{msg}</div>}
        <Setting level="simple">
        {pics.length === 0 ? (
          <div className="as-empty">
            No pictures yet. Import photos (or drop them here), or let the AI make some pictures to cut out.
          </div>
        ) : (
          <div className="as-grid">
            {pics.map((a) => (
              <AssetItem key={a.id} meta={a} usedBy={layersUsing(project, a.id).length} isBackground={project.background.imageAssetId === a.id} />
            ))}
          </div>
        )}
        </Setting>
        <Setting level="simple">
        <div className="as-status" title={ai.state === 'offline' ? `${ai.message} — importing and cutting by hand still work.` : ai.message}>
          <span className={`cm-ai ${ai.state === 'online' && ai.health?.ai !== false && !warming ? 'is-on' : ai.state === 'offline' ? 'is-off' : 'is-wait'}`} style={{ display: 'inline-flex' }}>
            <span className="cm-dot" />
          </span>
          <span className="as-status-text">
            {ai.state === 'online' ? (ai.health?.ai === false ? 'AI not installed' : warming ? 'AI is getting ready…' : 'AI ready') : ai.state === 'offline' ? 'AI helper off (restart Gluesday)' : 'Checking the AI helper…'}
          </span>
        </div>
        </Setting>
      </div>
      </LevelScope>
      </LevelRoot>
    </Panel>
  );
}

function AssetItem(props: { meta: AssetMeta; usedBy: number; isBackground: boolean }) {
  const { meta, usedBy, isBackground } = props;
  const url = useThumb(meta.id, 260);
  const [confirm, setConfirm] = useState(false);
  const loaded = hasAsset(meta.id);
  // (a picture from the reference library says whose it is)
  const credit = meta.source ? [meta.source.author, meta.source.license].filter(Boolean).join(' · ') : '';
  // an AI picture kept for later opens with the cut-out mask the generator made for it
  const openMat = () => {
    if (!loaded) return;
    const mask = aiMaskOf(useStore.getState().project, meta.id);
    openCuttingMat({ assetId: meta.id, maskAssetId: mask ?? undefined });
  };
  return (
    <div className="as-item" title={meta.prompt ? `AI prompt: ${meta.prompt}` : [meta.name, credit].filter(Boolean).join('\n')}>
      <PrintButton bare className="as-img" onClick={openMat} disabled={!loaded} aria-label={`Cut out ${meta.name}`}>
        {url ? <img src={url} alt="" draggable={false} /> : loaded ? <Spinner /> : <span className="as-empty">missing</span>}
      </PrintButton>
      <span className="as-kind">{meta.kind === 'generated' ? '✦ AI' : meta.source ? 'reference' : 'photo'}</span>
      <div className="as-name" title={credit ? `${meta.name}\n${credit}` : meta.name}>
        {meta.name.replace(/\.(png|jpe?g|webp)$/i, '')}
      </div>
      <div className="as-meta" title={`${meta.width} × ${meta.height} px`}>
        <span>
          {meta.width}×{meta.height}
        </span>
        <span className={isBackground || usedBy ? 'is-used' : ''}>{isBackground ? 'background' : usedBy ? `${usedBy} on card` : 'unused'}</span>
      </div>
      {/* picture-level actions sit on the print itself, so the card needs one button row only */}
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
      {confirm ? (
        <div className="as-confirm">
          <span>{usedBy ? `Also deletes ${usedBy} cut-out${usedBy > 1 ? 's' : ''}.` : 'Remove it?'}</span>
          <div className="as-btns as-btns-2">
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
          <Button size="sm" variant="primary" icon="scissors" onClick={openMat} disabled={!loaded} title="Open it on the cutting mat">
            Cut out
          </Button>
        </div>
      )}
    </div>
  );
}
