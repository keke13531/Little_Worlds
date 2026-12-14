import './styles/main.css';
import { mountLittleWorldsApp } from './app/app.ts';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Root element #app was not found.');
}

mountLittleWorldsApp(root);
