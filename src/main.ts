import { mount } from 'svelte';
import './styles/base.css';
import './styles/notebook.css';
import App from './App.svelte';
import { applyTheme, loadTheme } from './lib/theme';
import { registerServiceWorker } from './lib/pwa';

// Before the first paint, so a saved theme never flashes the wrong colors.
applyTheme(loadTheme());

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app element');

registerServiceWorker();

export default mount(App, { target });
