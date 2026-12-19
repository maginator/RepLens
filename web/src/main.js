import { mount } from 'svelte';
import './styles/style.css';
import App from './App.svelte';
import { refreshSession } from './lib/session.svelte.js';
import { startLanguage } from './lib/i18n.svelte.js';

startLanguage();

mount(App, { target: document.getElementById('app') });
refreshSession();
