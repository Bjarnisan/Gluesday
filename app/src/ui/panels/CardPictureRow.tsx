/**
 * "The card" section, under the picture list: choose a picture file for the card, see which picture is on it (a 56 px
 * thumbnail and its name), choose another one or take it off (docs/PIECE_DEFAULTS.md section 2 item 9; ledger UI-101).
 * The pure parts (what is on the card, the file flow) are in ui/ai/cardPicture.ts; this is only the row.
 * Interface level: part of the Setting "Picture printed on the card" (StylePanel.tsx): one value, one Setting.
 */
import type { Project } from '../../model/types';
import { Button } from '../kit';
import { setCardBackground } from '../ai/assetActions';
import { cardPictureOf, chooseCardPicture, useCardPictureThumb } from '../ai/cardPicture';
import { CHOOSE_AGAIN, CHOOSE_PICTURE, CHOOSE_PICTURE_HINT, REMOVE_PICTURE, REMOVE_PICTURE_HINT } from './defaultsText';
import { useSpotsWork } from '../../glitter/spots/find';
import { usePointing } from '../../glitter/spots/pointing';
import { glitterBrightSpots } from '../../glitter/spots/make';
import { GLITTER_TEXT } from '../../glitter/text';
import './defaults.css';

export function CardPictureRow(props: { project: Pick<Project, 'background' | 'assets' | 'canvas'> }) {
  const pic = cardPictureOf(props.project);
  const thumb = useCardPictureThumb(pic?.assetId);
  const spotsOn = useSpotsWork((s) => s.on);
  return (
    <div className="sp-pic">
      {pic && (
        <div className="sp-pic-have">
          <span className="sp-pic-thumb">{thumb ? <img src={thumb} alt="" /> : null}</span>
          <span className="sp-pic-name" title={pic.name}>
            {pic.name}
          </span>
        </div>
      )}
      <div className="sp-pic-actions">
        <Button icon="image" onClick={() => void chooseCardPicture()} title={CHOOSE_PICTURE_HINT}>
          {pic ? CHOOSE_AGAIN : CHOOSE_PICTURE}
        </Button>
        {pic && (
          <Button icon="glitter" onClick={() => void glitterBrightSpots('card')} title={GLITTER_TEXT.spots.hint}>
            {spotsOn ? GLITTER_TEXT.spots.working : GLITTER_TEXT.spots.button}
          </Button>
        )}
        {pic && (
          <Button icon="glitter" onClick={() => usePointing.getState().set({ of: 'card' })} title={GLITTER_TEXT.point.hint}>
            {GLITTER_TEXT.point.button}
          </Button>
        )}
        {pic && (
          <Button icon="trash" onClick={() => void setCardBackground(null)} title={REMOVE_PICTURE_HINT}>
            {REMOVE_PICTURE}
          </Button>
        )}
      </div>
    </div>
  );
}
