import { start } from './ui/app.ts';

const app = document.getElementById('app');
if (!app) throw new Error('no #app');
start(app);
