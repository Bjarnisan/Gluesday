/** Friendly hint card shown on an empty card. OWNER: panels/viewport agent. */
import { memo } from 'react';
import { Button, CutoutTitle, Panel } from '../kit';
import { openCuttingMat, openGenerate } from '../ai/actions';
import { addLettering } from '../panels/layerOps';
import { setTool } from './shortcuts';

export const EmptyState = memo(function EmptyState() {
  const addText = () => void addLettering();
  return (
    <div className="vp-empty vp-ui" onPointerDown={(e) => e.stopPropagation()}>
      <Panel tone="note" className="vp-empty-card">
        <div className="vp-empty-title">
          <CutoutTitle text="Empty card!" size={26} />
        </div>
        <p className="vp-empty-text">
          Drop a photo here or paste one (Ctrl+V) and choose what to cut out — or grab the scissors on the left: <b>T</b> letters, <b>S</b> shapes,{' '}
          <b>L</b> freehand, <b>P</b> tape, <b>G</b> glue.
        </p>
        <div className="vp-empty-actions">
          <Button icon="scissors" variant="primary" onClick={() => openCuttingMat({})}>
            Cut out a photo…
          </Button>
          <Button icon="text" onClick={addText}>
            Add lettering
          </Button>
          <Button icon="shape" onClick={() => setTool('shape')}>
            Cut a shape
          </Button>
          <Button icon="magic" onClick={() => openGenerate({})}>
            Make a picture with AI…
          </Button>
          <Button icon="sparkle" variant="plain" size="sm" onClick={() => void import('../panels/birthdayExample').then((m) => m.loadBirthdayExample()).catch((e) => console.error('example card failed to load', e))} title="Load a sample birthday card to play with">
            Show me an example
          </Button>
          <Button icon="sparkle" variant="plain" size="sm" onClick={() => void import('../panels/demo').then((m) => m.loadDemoProject()).catch((e) => console.error('demo card failed to load', e))} title="Load a sample Christmas card to play with">
            Christmas example
          </Button>
        </div>
      </Panel>
    </div>
  );
});
