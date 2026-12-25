/** Style › The card: send the card through the post, and how rough the trip was. */
import { useEffect, useState } from 'react';
import type { Project } from '../model/types';
import { Button, Slider } from '../ui/kit';
import { Setting } from '../ui/level/Setting';
import { DEFAULT_TRIP, INSIDE_STAYS_CLEAN, isInside, postLayer, sendThroughPost, takeOutOfPost } from './actions';

export function PostRow(props: { project: Project }) {
  const layer = postLayer(props.project);
  const kept = layer?.trip ?? DEFAULT_TRIP;
  const [value, setValue] = useState(kept);
  useEffect(() => setValue(kept), [kept]);
  return (
    <Setting level="more" changed={!!layer}>
      {layer ? (
        <>
          <Slider
            label="How rough the trip was"
            fx="age"
            value={value}
            min={0}
            max={1}
            step={0.05}
            ends={['Gentle', 'Rough']}
            format={(v) => `${Math.round(v * 100)} %`}
            hint="Bent corners, creases, scuffs, dirt and a postmark, all from one trip"
            onChange={setValue}
            onCommit={(v) => v !== kept && void sendThroughPost(v)}
          />
          <Button size="sm" onClick={takeOutOfPost} title="The card as it was before it was posted">
            Take it out of the post
          </Button>
        </>
      ) : isInside(props.project) ? (
        <p className="pk-dlg-hint">{INSIDE_STAYS_CLEAN}</p>
      ) : (
        <Button size="sm" onClick={() => void sendThroughPost(DEFAULT_TRIP)} title="Bent corners, soft creases, scuffs, a little dirt and a postmark. Undo takes it back.">
          Send it through the post
        </Button>
      )}
    </Setting>
  );
}
