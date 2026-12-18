// Expõe para o site só a função de imprimir (nada mais do computador fica acessível).
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('centerDesktop', {
  imprimir: (tipo) => ipcRenderer.invoke('imprimir', String(tipo)),
})
