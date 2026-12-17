/** Hook: the active UI theme object. OWNER: UI theme agent. */
import { useStore } from '../../state/store';
import { getUiTheme, type UiTheme } from './themes';

export function useUiTheme(): UiTheme {
  return getUiTheme(useStore((s) => s.ui.theme));
}

/** Switch the UI theme (persisted by the store in localStorage). */
export function setUiTheme(id: string): void {
  useStore.getState().setUi({ theme: getUiTheme(id).id });
}
