import { mount } from 'svelte';
import { addCollection } from '@iconify/svelte';
import iconCollections from 'virtual:briefsky-icons';
import './app.postcss';
import App from './App.svelte';

/* Icons are bundled at build time (see bundleIcons in vite.config.ts) — no runtime fetches. */
for (const collection of iconCollections) addCollection(collection);

/* The real visible viewport height, in px, as --app-h. CSS viewport units are unreliable on
   Android tablets: 100vh is the height with the browser toolbar hidden, and older WebViews have
   no 100dvh, so the kiosk grid came out taller than the screen and the switch row needed a scroll.
   innerHeight is always the area actually on screen. Read by .h-app / .min-h-app and the kiosk
   root font size in app.postcss. */
const setAppHeight = () => document.documentElement.style.setProperty('--app-h', `${window.innerHeight}px`);
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.addEventListener('orientationchange', () => setTimeout(setAppHeight, 300));

const app = mount(App, { target: document.getElementById('app')! });

export default app;
