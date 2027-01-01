import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import * as maplibregl from 'maplibre-gl';
import mapLibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { logBuildInfo } from './lib/buildInfo';
import { H2WProvider } from './lib/h2wContext';
import 'maplibre-gl/dist/maplibre-gl.css';
import './index.css';

logBuildInfo();

const effectiveMapLibreWorkerUrl = import.meta.env.DEV
  ? '/__maplibre-worker/maplibre-gl-worker.mjs'
  : mapLibreWorkerUrl;

if (typeof maplibregl.setWorkerUrl === 'function' && effectiveMapLibreWorkerUrl) {
  maplibregl.setWorkerUrl(effectiveMapLibreWorkerUrl);
}

try {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <H2WProvider>
          <App />
        </H2WProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
} catch (err: any) {
  const root = document.getElementById('root');
  if (root) {
    root.replaceChildren();
    const box = document.createElement('div');
    box.setAttribute(
      'style',
      'padding:24px;background:#05070f;color:#ff5555;font-family:sans-serif;height:100vh;box-sizing:border-box;'
    );
    const title = document.createElement('h3');
    title.textContent = 'Errore di Avvio Applet';
    const pre = document.createElement('pre');
    pre.setAttribute('style', 'white-space:pre-wrap;font-size:12px;');
    pre.textContent = String(err?.message || err || '');
    box.appendChild(title);
    box.appendChild(pre);
    root.appendChild(box);
  }
}



