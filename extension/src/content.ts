import { ask } from './ask.ts';
import { onSettings, readSettings, saveSetting } from './settings.ts';
import { onYouTube } from './youtube.ts';

onYouTube({
  doc: document, state: () => ask('state'), settings: readSettings, onSettings,
  numbers: (ids) => ask('badges', { ids }), score: (id) => ask('score', { id }), turn: (on) => saveSetting('badges', on),
});
