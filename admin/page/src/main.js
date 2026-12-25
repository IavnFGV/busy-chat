import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { dress } from './telegram.js';

dress();
const target = document.getElementById('app');
target.textContent = '';
mount(App, { target });
