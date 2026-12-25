/** The first choice of the Cut tool: a piece of paper, a window in the card, or holes poked through everything (the tool 'hole', HoleFlyout.tsx). */
import { useStore } from '../../state/store';
import { ChoiceChips } from '../kit';
import { setTool, TOOL_HINTS } from '../viewport/shortcuts';
import { useToolPrefs } from './toolPrefs';

export function CutChoice() {
  const cut = useToolPrefs((s) => s.lassoCut);
  const holes = useStore((s) => s.ui.tool === 'hole');
  return (
    <ChoiceChips<'paper' | 'window' | 'card' | 'holes'>
      ariaLabel="What you cut"
      value={holes ? 'holes' : cut}
      columns={3}
      options={[
        { value: 'paper', label: 'Paper', hint: 'A piece of coloured paper to glue on the card' },
        { value: 'window', label: 'Window', hint: 'A hole in the card itself, with or without tissue paper behind it' },
        { value: 'holes', label: 'Holes', hint: 'Small round holes through everything that lies there, with a pin, an awl, a pencil or a hole punch (O)' },
      ]}
      onChange={(v) => {
        if (v === 'holes') return setTool('hole');
        useToolPrefs.getState().set({ lassoCut: v });
        if (holes) setTool('lasso');
        useStore.getState().setUi({ status: v === 'window' ? 'Window: draw a loop on the card, it becomes a hole in it.' : TOOL_HINTS.lasso });
      }}
    />
  );
}
