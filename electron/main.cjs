const { app, BrowserWindow, ipcMain, shell } = require('electron')
const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')

const PORT = Number(process.env.STEM_ZALO_TOOL_PORT || 17381)
const BASE_URL = 'http://127.0.0.1:' + PORT
const WEBSITE = 'https://stem-manager-school.vercel.app'
const ROOT = path.resolve(__dirname, '..')
let win = null
let child = null
let ownsChild = false
let launchError = ''
let startupOutput = ''

function captureOutput(stream) {
  if (!stream) return
  stream.setEncoding('utf8')
  stream.on('data', chunk => { startupOutput = (startupOutput + chunk).slice(-6000) })
}

app.setAppUserModelId('vn.ltgedu.stemmanager.zalo')

function healthy(timeout = 900) {
  return new Promise(resolve => {
    const req = http.get(BASE_URL + '/api/health', { timeout }, res => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', part => { data += part })
      res.on('end', () => {
        try { resolve(res.statusCode === 200 && JSON.parse(data).ok === true) }
        catch { resolve(false) }
      })
    })
    req.on('timeout', () => { req.destroy(); resolve(false) })
    req.on('error', () => resolve(false))
  })
}
function commandForTool() {
  const isWindows = process.platform === 'win32'
  const isMac = process.platform === 'darwin'
  if (!isWindows && !isMac) throw new Error('Tool Zalo hiện chỉ hỗ trợ Windows và macOS.')
  const executableName = isWindows ? 'zalo_draft_tool.exe' : 'zalo_draft_tool'
  const sidecarFolder = 'zalo-tool'
  if (app.isPackaged) {
    const executable = path.join(process.resourcesPath, sidecarFolder, executableName)
    if (!fs.existsSync(executable)) throw new Error('Không tìm thấy tool Zalo đi kèm ứng dụng. Hãy tải đúng bộ cài cho hệ điều hành này.')
    return { command: executable, args: [] }
  }
  const buildFolder = isWindows ? 'zalo-sidecar' : 'zalo-sidecar-mac'
  const executable = path.join(ROOT, 'build', buildFolder, executableName)
  if (fs.existsSync(executable)) return { command: executable, args: [] }
  const script = path.join(ROOT, 'src', 'local-tool', 'zalo_draft_tool.py')
  if (!fs.existsSync(script)) throw new Error('Không tìm thấy mã nguồn tool Zalo.')
  return { command: process.env.STEM_ZALO_PYTHON || (isMac ? 'python3' : 'python'), args: [script] }
}
function terminateToolProcess(target) {
  if (!target) return
  if (process.platform === 'darwin' && target.pid) {
    try { process.kill(-target.pid, 'SIGTERM'); return } catch { /* Fall back to terminating the direct child. */ }
  }
  target.kill()
}
async function startTool() {
  launchError = ''
  startupOutput = ''
  if (await healthy()) return { ok: true, running: true, owned: ownsChild, message: ownsChild ? 'Tool đang chạy.' : 'Tool đã chạy trên máy này.' }
  if (child && child.exitCode === null) return { ok: false, running: false, owned: true, message: 'Tool đang khởi động. Chờ một lát rồi kiểm tra lại.' }
  try {
    const { command, args } = commandForTool()
    const extra = (process.env.STEM_ZALO_TOOL_ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)
    const origins = [...new Set(['http://localhost:5173', 'http://127.0.0.1:5173', WEBSITE, ...extra])].join(',')
    child = spawn(command, args, {
      cwd: app.isPackaged ? path.dirname(command) : ROOT, windowsHide: process.platform === 'win32', detached: process.platform === 'darwin', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, STEM_ZALO_TOOL_PORT: String(PORT), STEM_ZALO_TOOL_ALLOWED_ORIGINS: origins },
    })
    ownsChild = true
    captureOutput(child.stdout)
    captureOutput(child.stderr)
    child.once('error', error => { launchError = 'Không khởi động được tool: ' + error.message; child = null; ownsChild = false })
    child.once('close', code => { if (code && code !== 0 && !launchError) launchError = startupOutput.trim() || ('Tool dừng với mã lỗi ' + code + '.'); child = null; ownsChild = false })
    for (let i = 0; i < 24; i += 1) {
      if (await healthy(500)) return { ok: true, running: true, owned: true, message: 'Tool Zalo đang chạy. Mở website để sử dụng.' }
      if (!child) break
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    if (child) { terminateToolProcess(child); child = null; ownsChild = false }
    const detail = startupOutput.trim().split(/\r?\n/).filter(Boolean).slice(-5).join(' ').replace(/\s+/g, ' ').slice(-800)
    return { ok: false, running: false, owned: false, message: launchError || (detail ? detail : 'Tool không phản hồi trên cổng ' + PORT + '. Hãy đóng tool Zalo cũ hoặc kiểm tra cổng đang được dùng.') }
  } catch (error) {
    return { ok: false, running: false, owned: false, message: error instanceof Error ? error.message : 'Không thể khởi động tool.' }
  }
}
async function stopTool() {
  if (!child || !ownsChild) {
    const running = await healthy()
    return { ok: !running, running, owned: false, message: running ? 'Tool được khởi chạy bên ngoài ứng dụng; hãy đóng cửa sổ tool đã mở trước đó.' : 'Tool đã dừng.' }
  }
  const current = child
  terminateToolProcess(current)
  await new Promise(resolve => { const timer = setTimeout(resolve, 2500); current.once('exit', () => { clearTimeout(timer); resolve() }) })
  child = null
  ownsChild = false
  const running = await healthy()
  return { ok: !running, running, owned: false, message: running ? 'Tool này đã dừng nhưng còn dịch vụ khác dùng cổng ' + PORT + '.' : 'Đã dừng tool Zalo.' }
}
async function getStatus() {
  const running = await healthy()
  return { running, owned: running && ownsChild, platform: process.platform, message: running ? (ownsChild ? 'Tool đang chạy từ ứng dụng này.' : 'Đã phát hiện tool đang chạy trên máy.') : 'Tool đang dừng.' }
}
function registerIpc() {
  ipcMain.handle('tool:status', getStatus)
  ipcMain.handle('tool:start', startTool)
  ipcMain.handle('tool:stop', stopTool)
  ipcMain.handle('app:open-website', async () => { await shell.openExternal(WEBSITE); return { ok: true } })
  ipcMain.handle('app:open-local-tool', async () => {
    if (!(await healthy())) return { ok: false, message: 'Hãy khởi chạy tool trước.' }
    await shell.openExternal(BASE_URL)
    return { ok: true }
  })
}
function createWindow() {
  win = new BrowserWindow({
    width: 500, height: 610, minWidth: 430, minHeight: 540,
    title: 'STEM Manager · Tool Zalo', backgroundColor: '#f7f8fb', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'))
  win.on('closed', () => { win = null })
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(() => { registerIpc(); createWindow() })
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('before-quit', () => { if (child && ownsChild) { terminateToolProcess(child); child = null; ownsChild = false } })
}
