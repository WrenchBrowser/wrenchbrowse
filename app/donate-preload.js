'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Exposed only to the built-in donation page (donate.html), never to websites.
contextBridge.exposeInMainWorld('wbDonate', {
  info: () => ipcRenderer.invoke('donate:info'),
  copy: (text) => ipcRenderer.invoke('donate:copy', text),
  startBrowsing: () => ipcRenderer.invoke('donate:start-browsing'),
});
