/** Applies the current UI theme. OWNER: UI theme agent. PLACEHOLDER. */
import React, { useEffect } from 'react';
import { useStore } from '../../state/store';

export function ThemeProvider(props: { children: React.ReactNode }) {
  const theme = useStore((s) => s.ui.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return <>{props.children}</>;
}
