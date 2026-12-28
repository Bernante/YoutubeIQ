import { ask } from './ask.ts';
import { onSettings, readSettings } from './settings.ts';
import { onYouTube } from './youtube.ts';

onYouTube({ doc: document, state: () => ask('state'), settings: readSettings, onSettings });
