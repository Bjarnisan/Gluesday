import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts/loadFonts';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
