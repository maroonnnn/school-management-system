import '@fontsource/cairo/400.css';
import '@fontsource/cairo/500.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { isEnglish } from './i18n'; // first: sets the language and the page direction before anything renders

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';

// Bootstrap's RTL build for Arabic, the normal build for English; our own styles load after it so they win.
const bootstrap = isEnglish ? import('bootstrap/dist/css/bootstrap.min.css') : import('bootstrap/dist/css/bootstrap.rtl.min.css');
bootstrap
  .then(() => import('./index.css'))
  .then(() => import('./theme.css'))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  });

// Offline support for the attendance kiosk (ATT-21): only on secure origins (https or localhost)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
