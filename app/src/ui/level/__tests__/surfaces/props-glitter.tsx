/**
 * The Properties section of a glitter layer (props:glitter): Colour, Blow again and Remove glitter in Simple (3); All adds
 * Flake size and Pour more. The flyout is covered step by step in glitter/__tests__/flyout.test.tsx (the runner here renders
 * the store's initial tool settings, which is only the Glue step).
 */
import { GlitterProps } from '../../../../glitter/ui/GlitterProps';
import { createGlitterLayer } from '../../../../glitter/model';
import { createProject } from '../../../../model/factory';
import type { SurfaceFixture } from '../coverageKit';

export const surface: SurfaceFixture = {
  id: 'props:glitter',
  title: 'Glitter layer',
  render: () => {
    const l = createGlitterLayer(createProject());
    l.depositId = 'gd0123456789abcdef';
    l.stats = { held: 12000, stray: 3000, seam: 10, offCard: 90000 };
    l.inks = ['gold'];
    return <GlitterProps layer={l} />;
  },
};
