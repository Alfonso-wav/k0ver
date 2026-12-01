const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('k0verHome', {
  // Devuelve si ha funcionado.
  go: (action, query) => ipcRenderer.invoke('home:go', action, query),
  close: () => ipcRenderer.send('home:close'),
  showPage: (name) => ipcRenderer.send('home:page', name), // "home" o "artists"
  togglePlay: () => ipcRenderer.send('home:play-pause'),
  toggleVisualizer: () => ipcRenderer.send('home:visualizer'),
  onPlaying: (callback) => ipcRenderer.on('home:playing', (e, on) => callback(on))
});

// Para la biblioteca de artistas (src/artists).
contextBridge.exposeInMainWorld('k0verArtists', {
  call: (name, ...args) => ipcRenderer.invoke('artists:call', name, ...args),
  onChange: (callback) => ipcRenderer.on('artists:changed', () => callback()),
  // Qué suena: { id, title } o null.
  onSource: (callback) => ipcRenderer.on('artists:source', (e, source) => callback(source)),
  // Hay que enseñar lo que suena.
  onWanted: (callback) => ipcRenderer.on('artists:wanted', () => callback())
});
