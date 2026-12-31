import { saveBlob } from '../../web/src/win.ts';
import { ask } from './ask.ts';
import { isCompanionClosed, isPanelClosed, onSettings, readAiMode, readSettings, saveAiMode, saveCompanionClosed, savePanelClosed, saveSetting } from './settings.ts';
import { onYouTube } from './youtube.ts';

onYouTube({
  doc: document, state: () => ask('state'), settings: readSettings, onSettings,
  numbers: (ids) => ask('badges', { ids }), score: (id) => ask('score', { id }), turn: (on) => saveSetting('badges', on),
  panel: (id) => ask('panel', { id }), isClosed: isPanelClosed, saveClosed: savePanelClosed,
  look: (term) => ask('look', { term }), scoreTerm: (term) => ask('score-term', { term }), results: (term, ids) => ask('results', { term, ids }), isCompanionClosed, saveCompanionClosed,
  aiMode: readAiMode, saveAi: saveAiMode, hideShorts: (on) => saveSetting('hide-shorts', on), labelled: () => ask('ai-videos'), saw: (id) => ask('ai-video', { id }),
  copy: (text) => navigator.clipboard.writeText(text), save: (csv, name) => saveBlob(new Blob([csv], { type: 'text/csv' }), name),
});
