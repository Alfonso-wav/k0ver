const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('k0ver', {
  close: () => ipcRenderer.send('visualizer:close'),
  toggleFullScreen: () => ipcRenderer.send('visualizer:fullscreen'),
  togglePlay: () => ipcRenderer.send('visualizer:play-pause'),
  onAdvancing: (callback) => ipcRenderer.on('visualizer:advancing', (e, on) => callback(on)),
  escape: () => ipcRenderer.send('visualizer:escape'),
  // Devuelve si estaba minimizada y se ha restaurado.
  restoreAnalysis: () => ipcRenderer.invoke('visualizer:restore-analysis'),
  setSubtitles: (on) => ipcRenderer.send('visualizer:subtitles', on),
  setTranslation: (language) => ipcRenderer.send('visualizer:translate', language),
  onTranslation: (callback) => ipcRenderer.on('visualizer:translation', (e, data) => callback(data)),
  onLyrics: (callback) => ipcRenderer.on('visualizer:lyrics', (e, data) => callback(data)),
  onPlayback: (callback) => ipcRenderer.on('visualizer:playback', (e, data) => callback(data))
});
