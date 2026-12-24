'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sg', {
  onItems: (fn) => ipcRenderer.on('items', (_e, d) => fn(d)),
  onSelect: (fn) => ipcRenderer.on('select', (_e, i) => fn(i)),
  pick: (i) => ipcRenderer.send('suggest:pick', i),
  hover: (b) => ipcRenderer.send('suggest:hover', !!b),
});
