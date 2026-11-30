const { contextBridge, ipcRenderer } = require('electron');

const IN = ['state', 'cursor', 'click', 'tool', 'clear', 'toast', 'display', 'capture'];
const OUT = ['exit-draw', 'tool', 'clear-all'];

contextBridge.exposeInMainWorld('ink', {
  on: (channel, fn) => {
    if (IN.includes(channel)) ipcRenderer.on(channel, (_e, data) => fn(data));
  },
  send: (channel, data) => {
    if (OUT.includes(channel)) ipcRenderer.send(channel, data);
  },
});
