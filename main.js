// CenterOS para Windows: abre o sistema e manda cada impressão direto para a impressora certa.
const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { execFile } = require('child_process')
const { autoUpdater } = require('electron-updater')

const SITE = 'https://center-celulares.vercel.app'
const TIPOS = ['a4', 'cupom', 'etiqueta']
let principal = null
let janelaCfg = null

// --- configuração (fica no computador, em %APPDATA%\CenterOS\impressoras.json)
const arquivoCfg = () => path.join(app.getPath('userData'), 'impressoras.json')
function lerCfg() { try { return JSON.parse(fs.readFileSync(arquivoCfg(), 'utf8')) } catch { return {} } }
function salvarCfg(c) { fs.writeFileSync(arquivoCfg(), JSON.stringify(c, null, 2)) }

const doSite = (url) => { try { return new URL(url).origin === SITE } catch { return false } }
const prefs = () => ({ preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false })

function avisar(texto) {
  if (!principal || principal.isDestroyed()) return
  principal.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('aviso-rapido', { detail: ${JSON.stringify(texto)} }))`).catch(() => {})
}

// links do sistema abrem em janela do programa; WhatsApp, mapas etc. no navegador
function prepararJanela(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (doSite(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 560, height: 780, autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: prefs() } }
    }
    if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => { if (!doSite(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url) } })
  win.webContents.on('did-create-window', (filha) => prepararJanela(filha))
}

// --- impressão direta
// Monta um PDF do tamanho exato da página (cupom 80 mm, A4, etiqueta) e manda pelo SumatraPDF.
// Imprimir direto pelo Chromium ignora o tamanho do cupom em várias térmicas (sai papel em branco).
function caminhoSumatra() {
  const c = app.isPackaged ? path.join(process.resourcesPath, 'SumatraPDF.exe') : path.join(__dirname, 'vendor', 'SumatraPDF.exe')
  return fs.existsSync(c) ? c : null
}
async function gerarPdf(wc, tipo) {
  return wc.printToPDF({
    printBackground: true,
    preferCSSPageSize: true, // usa o @page do sistema (80 mm no cupom, tamanho da etiqueta)
    pageSize: 'A4',          // só vale quando a página não diz o tamanho
    margins: tipo === 'a4' ? { marginType: 'default' } : { marginType: 'none' },
  })
}
function enviarPdf(pdf, nome, tipo) {
  const sumatra = caminhoSumatra()
  if (!sumatra) return Promise.resolve(false)
  const arq = path.join(os.tmpdir(), `centeros-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`)
  fs.writeFileSync(arq, pdf)
  const ajuste = tipo === 'a4' ? 'fit' : 'noscale'
  return new Promise((res) => {
    execFile(sumatra, ['-print-to', nome, '-print-settings', ajuste, '-silent', '-exit-when-done', arq], { timeout: 60000, windowsHide: true }, (err) => {
      setTimeout(() => fs.unlink(arq, () => {}), 30000)
      res(!err)
    })
  })
}
function imprimirChromium(wc, nome, tipo) {
  const opcoes = { silent: true, deviceName: nome, printBackground: true }
  if (tipo !== 'a4') opcoes.margins = { marginType: 'none' }
  return new Promise((res) => wc.print(opcoes, (ok) => res(ok)))
}
async function imprimirEm(wc, nome, tipo) {
  try {
    if (await enviarPdf(await gerarPdf(wc, tipo), nome, tipo)) return true
  } catch { /* tenta do outro jeito */ }
  return imprimirChromium(wc, nome, tipo)
}

ipcMain.handle('imprimir', async (e, tipo) => {
  if (!TIPOS.includes(tipo) || !doSite(e.sender.getURL())) return { ok: false }
  const nome = lerCfg()[tipo]
  if (!nome) return { ok: false, erro: 'Impressora não escolhida' }
  const ok = await imprimirEm(e.sender, nome, tipo)
  const janela = BrowserWindow.fromWebContents(e.sender)
  if (ok) {
    avisar(`Enviado para ${nome}`)
    if (janela && janela !== principal) setTimeout(() => { if (!janela.isDestroyed()) janela.close() }, 400)
  }
  return ok ? { ok: true, impressora: nome } : { ok: false, erro: 'Falhou ao imprimir' }
})

// --- janela "Impressoras"
ipcMain.handle('cfg:ler', async () => ({
  cfg: lerCfg(),
  impressoras: (await principal.webContents.getPrintersAsync()).map((p) => ({ nome: p.name, rotulo: p.displayName || p.name, padrao: !!p.isDefault })),
  comWindows: app.getLoginItemSettings().openAtLogin,
  versao: app.getVersion(),
}))
ipcMain.handle('cfg:salvar', (_e, dados) => {
  const c = {}
  for (const t of TIPOS) if (typeof dados?.cfg?.[t] === 'string' && dados.cfg[t]) c[t] = dados.cfg[t]
  salvarCfg(c)
  app.setLoginItemSettings({ openAtLogin: !!dados?.comWindows })
  avisar('Impressoras salvas')
  return true
})
ipcMain.handle('cfg:testar', async (_e, tipo, nome) => {
  if (!TIPOS.includes(tipo) || !nome) return false
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  const largura = tipo === 'a4' ? '180mm' : '72mm'
  const pagina = tipo === 'a4' ? '' : `<style>@page{size:80mm 60mm;margin:0}</style>`
  const html = `<html><head>${pagina}</head><body style="font-family:Arial;width:${largura};margin:0 auto;padding:4mm 0">
    <h2 style="margin:0">CenterOS</h2><p>Teste de impressão: <b>${{ a4: 'OS e folhas A4', cupom: 'Cupom', etiqueta: 'Etiquetas' }[tipo]}</b></p>
    <p>${new Date().toLocaleString('pt-BR')}</p></body></html>`
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const ok = await imprimirEm(w.webContents, nome, tipo)
  w.destroy()
  return ok
})

function abrirImpressoras() {
  if (janelaCfg && !janelaCfg.isDestroyed()) return janelaCfg.focus()
  janelaCfg = new BrowserWindow({
    width: 680, height: 520, useContentSize: true, parent: principal, modal: true, resizable: true, minWidth: 600, minHeight: 460, autoHideMenuBar: true, title: 'Impressoras',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'impressoras-preload.js'), contextIsolation: true, sandbox: true },
  })
  janelaCfg.loadFile('impressoras.html')
}
ipcMain.on('cfg:fechar', () => janelaCfg?.close())

// --- atualização automática do programa
function verificarAtualizacao() {
  if (!app.isPackaged) return
  autoUpdater.checkForUpdates().catch(() => {})
}
autoUpdater.on('update-downloaded', async (info) => {
  const r = await dialog.showMessageBox(principal, {
    type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0, cancelId: 1,
    title: 'Atualização do CenterOS', message: `A versão ${info.version} do programa está pronta.`, detail: 'Reinicie para usar. Se escolher "Depois", ela entra quando fechar o programa.',
  })
  if (r.response === 0) autoUpdater.quitAndInstall()
})

// --- programa
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (principal) { if (principal.isMinimized()) principal.restore(); principal.focus() } })

app.whenReady().then(() => {
  principal = new BrowserWindow({
    width: 1366, height: 860, minWidth: 900, minHeight: 600, title: 'CenterOS — Center Celulares', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'), backgroundColor: '#0b0f17', webPreferences: prefs(),
  })
  principal.maximize()
  principal.once('ready-to-show', () => principal.show())
  prepararJanela(principal)
  principal.on('page-title-updated', (e) => e.preventDefault())
  principal.loadURL(SITE)
  principal.webContents.on('did-fail-load', (_e, cod, _d, url, principalFrame) => {
    if (!principalFrame || cod === -3) return
    principal.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="background:#0b0f17;color:#e6e9ef;font-family:Segoe UI,Arial;display:grid;place-items:center;height:100vh;margin:0">
      <div style="text-align:center"><h2>Sem conexão com o CenterOS</h2><p>Confira a internet do computador.</p>
      <button onclick="location.href='${SITE}'" style="padding:10px 22px;border-radius:8px;border:0;background:#3b82f6;color:#fff;font-size:15px">Tentar de novo</button></div></body>`))
  })

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Impressoras', click: abrirImpressoras },
    { label: 'Recarregar', accelerator: 'F5', click: () => principal.webContents.reload() },
    { label: 'Zoom', submenu: [{ role: 'zoomIn', label: 'Aumentar' }, { role: 'zoomOut', label: 'Diminuir' }, { role: 'resetZoom', label: 'Tamanho normal' }] },
    { label: 'Sobre', click: () => dialog.showMessageBox(principal, { title: 'CenterOS', message: `CenterOS para Windows\nVersão ${app.getVersion()}` }) },
  ]))

  if (!Object.keys(lerCfg()).length) setTimeout(abrirImpressoras, 1500) // primeira vez: já pede as impressoras
  verificarAtualizacao()
  setInterval(verificarAtualizacao, 6 * 60 * 60 * 1000)
})
app.on('window-all-closed', () => app.quit())
