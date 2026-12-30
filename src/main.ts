import './app/styles.css';
import { mountGame } from './app/controller';

const app = document.getElementById('app');

if (!app) {
  throw new Error('Missing #app root element');
}

mountGame(app);
