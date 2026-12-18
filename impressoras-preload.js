const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('cfg', {
  ler: () => ipcRenderer.invoke('cfg:ler'),
  salvar: (d) => ipcRenderer.invoke('cfg:salvar', d),
  testar: (tipo, nome) => ipcRenderer.invoke('cfg:testar', tipo, nome),
  fechar: () => ipcRenderer.send('cfg:fechar'),
})
