import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/inter/wght.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './styles.css';
import './lib/install';
import { initDebug } from './lib/debug';
import { initReadability } from './lib/readability';
import { useGame } from './lib/store';

initDebug(useGame.getState);
initReadability();

// Nach einem Update fehlen alte Programmteile: neu laden statt Fehlerseite (höchstens alle 30 s).
const RELOAD_KEY = 'vtt-chunk-reload';
const RELOAD_PAUSE_MS = 30_000;
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_PAUSE_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  e.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
