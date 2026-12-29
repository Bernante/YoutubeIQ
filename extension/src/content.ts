import { saveBlob } from '../../web/src/win.ts';
import { ask } from './ask.ts';
import { isPanelClosed, onSettings, readSettings, savePanelClosed, saveSetting } from './settings.ts';
import { onYouTube } from './youtube.ts';

onYouTube({
  doc: document, state: () => ask('state'), settings: readSettings, onSettings,
  numbers: (ids) => ask('badges', { ids }), score: (id) => ask('score', { id }), turn: (on) => saveSetting('badges', on),
  panel: (id) => ask('panel', { id }), isClosed: isPanelClosed, saveClosed: savePanelClosed,
  copy: (text) => navigator.clipboard.writeText(text), save: (csv, name) => saveBlob(new Blob([csv], { type: 'text/csv' }), name),
});
