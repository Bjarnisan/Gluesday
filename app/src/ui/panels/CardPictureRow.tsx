/**
 * "The card" section, under the picture list: choose a picture file for the card, see which picture is on it (a 56 px
 * thumbnail and its name), choose another one or take it off (docs/PIECE_DEFAULTS.md section 2 item 9; ledger UI-101).
 * The pure parts (what is on the card, the file flow) are in ui/ai/cardPicture.ts; this is only the row.
 * Interface level: basic (a Setting declared "simple").
 */
import type { Project } from '../../model/types';
import { CardPictureFraming } from './CardPictureFraming';
import { Button } from '../kit';
import { setCardBackground } from '../ai/assetActions';
import { cardPictureOf, chooseCardPicture, useCardPictureThumb } from '../ai/cardPicture';
import { Setting } from '../level/Setting';
import { CHOOSE_AGAIN, CHOOSE_PICTURE, CHOOSE_PICTURE_HINT, REMOVE_PICTURE, REMOVE_PICTURE_HINT } from './defaultsText';
import './defaults.css';

export function CardPictureRow(props: { project: Pick<Project, 'background' | 'assets' | 'canvas'> }) {
  const pic = cardPictureOf(props.project);
  const thumb = useCardPictureThumb(pic?.assetId);
  return (
    <>
    <Setting level="simple">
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
            <Button icon="trash" onClick={() => void setCardBackground(null)} title={REMOVE_PICTURE_HINT}>
              {REMOVE_PICTURE}
            </Button>
          )}
        </div>
      </div>
    </Setting>
    {/* where the picture sits and how far it is zoomed (owner answer card-picture-move) */}
    {pic && <CardPictureFraming project={props.project} />}
    </>
  );
}
