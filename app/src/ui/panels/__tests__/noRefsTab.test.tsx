/**
 * The panel on the right has no tab for references (owner, 1 Jan 2027). What a card of an earlier version had pinned there is not lost:
 * it lies with the other pictures in the Assets tab and is still saved with the card.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { AssetKind, AssetMeta } from '../../../model/types';
import { normalizeProject } from '../../../project/zip';
import { useStore } from '../../../state/store';
import { AssetsPanel } from '../../ai/AssetsPanel';
import { removePictureAsset } from '../../ai/assetActions';
import { pictureAssets } from '../../ai/sources';
import { RightPanel } from '../RightPanel';

const meta = (id: string, kind: AssetKind, createdAt: number, more: Partial<AssetMeta> = {}): AssetMeta => ({ id, kind, name: `${id}.jpg`, mime: 'image/jpeg', width: 40, height: 30, createdAt, ...more }) as AssetMeta;
const initial = useStore.getInitialState();
const was = { project: initial.project, ui: initial.ui };

/** A card as an earlier version saved it: a photo, a picture pinned from the library, an own one pinned, and a mask. */
function oldCard() {
  const p = structuredClone(createProject({ name: 'Pinned' }));
  p.assets = {
    photo: meta('photo', 'source', 1),
    torn: meta('torn', 'reference', 2, { source: { category: '03-torn-edges', file: 'x.jpg', author: 'A. Maker', license: 'CC0' } }),
    own: meta('own', 'reference', 3),
    mask: meta('mask', 'mask', 4, { parentId: 'photo' }),
  };
  p.referenceAssetIds = ['torn', 'own'];
  return normalizeProject(JSON.parse(JSON.stringify(p)));
}
/** (drawing on a server reads the first state of the store) */
function show(project = oldCard(), rightTab = 'layers') {
  useStore.setState({ project });
  useStore.getState().setUi({ rightTab });
  initial.project = project;
  initial.ui = useStore.getState().ui;
}

describe('the panel without a References tab', () => {
  beforeEach(() => show());
  afterEach(() => {
    Object.assign(initial, was);
    useStore.setState(was);
  });

  it('has the five other tabs', () => {
    const html = renderToStaticMarkup(<RightPanel />);
    const tabs = [...html.matchAll(/role="tab"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').trim());
    expect(tabs).toEqual(['Layers', 'Style', 'Light', 'Assets', 'History']);
  });

  it('shows the layers when something still asks for the tab that is gone', () => {
    show(oldCard(), 'references');
    expect(renderToStaticMarkup(<RightPanel />)).toMatch(/class="rp-body" data-tab="layers"/);
  });

  it('pinned pictures of an earlier version are in the card and lie in the Assets tab, with whose they are', () => {
    const p = useStore.getState().project;
    expect(p.referenceAssetIds).toEqual(['torn', 'own']);
    expect(pictureAssets(p).map((a) => a.id)).toEqual(['own', 'torn', 'photo']);
    const html = renderToStaticMarkup(<AssetsPanel />);
    for (const name of ['Cut out own.jpg', 'Cut out torn.jpg', 'Cut out photo.jpg', 'A. Maker · CC0']) expect(html).toContain(name);
    expect(html.match(/>reference</g)).toHaveLength(1);
  });

  it('can be removed there', () => {
    removePictureAsset('torn', true);
    const p = useStore.getState().project;
    expect(p.referenceAssetIds).toEqual(['own']);
    expect(Object.keys(p.assets)).toEqual(['photo', 'own', 'mask']);
  });
});
