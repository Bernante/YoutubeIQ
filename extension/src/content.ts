import { saveBlob } from '../../web/src/win.ts';
import { ask } from './ask.ts';
import { isCompanionClosed, isPanelClosed, onSettings, readAiMode, readRpm, readSettings, saveAiMode, saveCompanionClosed, savePanelClosed, saveRpm, saveSetting } from './settings.ts';
import { onYouTube } from './youtube.ts';

onYouTube({
  doc: document, state: () => ask('state'), settings: readSettings, onSettings,
  numbers: (ids) => ask('badges', { ids }), score: (id) => ask('score', { id }), turn: (on) => saveSetting('badges', on),
  panel: (id) => ask('panel', { id }), isClosed: isPanelClosed, saveClosed: savePanelClosed,
  look: (term) => ask('look', { term }), scoreTerm: (term) => ask('score-term', { term }), results: (term, ids) => ask('results', { term, ids }), isCompanionClosed, saveCompanionClosed,
  channel: (name, brief) => ask('channel', { channel: name, brief }), similar: (id) => ask('similar', { channel: id }), channelVideos: (id, next) => ask('channel-videos', { channel: id, page: next }), rpm: readRpm, saveRpm,
  toolbar: (fresh) => ask('toolbar', { fresh }), open: (tool) => ask('open', { tool }),
  aiMode: readAiMode, saveAi: saveAiMode, hideShorts: (on) => saveSetting('hide-shorts', on), labelled: () => ask('ai-videos'), saw: (id) => ask('ai-video', { id }),
  copy: (text) => navigator.clipboard.writeText(text), save: (csv, name) => saveBlob(new Blob([csv], { type: 'text/csv' }), name),
});
