import './app/styles.css';
import { mountGame } from './app/controller';

const app = document.getElementById('app');

if (!app) {
  throw new Error('Missing #app root element');
}

mountGame(app);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Offline registration failed silently; app continues running normally.
    });
  });
}
