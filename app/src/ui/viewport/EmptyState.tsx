/** Friendly hint card shown on an empty card. OWNER: panels/viewport agent. */
import { memo } from 'react';
import { Button, CutoutTitle, Panel } from '../kit';
import { openCuttingMat, openGenerate } from '../ai/actions';
import { addLettering } from '../panels/layerOps';
import { setTool } from './shortcuts';
import { startCardFromPhoto } from '../dialogs/photoStart';
import { startDrawing } from '../../drawing/start';
import { useLastCard } from '../../project/lastCardQuestion';
import { LastCardQuestion } from './LastCardQuestion';

export const EmptyState = memo(function EmptyState() {
  const addText = () => void addLettering();
  const { waiting, ask, answered } = useLastCard();
  if (ask) return <LastCardQuestion />;
  if (waiting) return null;
  return (
    <div className="vp-empty vp-ui" onPointerDown={(e) => e.stopPropagation()}>
      <Panel tone="note" className="vp-empty-card">
        <div className="vp-empty-title">
          <CutoutTitle text="Empty card!" size={26} />
        </div>
        <p className="vp-empty-text">
          Put something on it to begin. <b>Cut out a photo</b> takes a person or thing out of a picture and puts it on this card. <b>Start from my own photo</b> turns the whole photo into the card.
        </p>
        <div className="vp-empty-actions">
          <Button icon="scissors" variant="primary" autoFocus={answered} onClick={() => openCuttingMat({})} title="Pick a picture, then choose the part to keep: a person, a pet, a thing.">
            Cut out a photo…
          </Button>
          <Button icon="image" onClick={() => void startCardFromPhoto()} title="A new card the shape of your photo, with the photo printed on it. You can crop it.">
            Start from my own photo…
          </Button>
          <Button icon="image" onClick={() => void startDrawing()} title="A photo or scan of a drawing (a child's, say) becomes real paper pieces you can move and change.">
            Turn a drawing into paper…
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
        <p className="vp-empty-more">You can also drop a picture here or paste one (Ctrl+V). More tools are on the left.</p>
      </Panel>
    </div>
  );
});
