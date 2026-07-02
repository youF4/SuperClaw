/**
 * SuperClaw 主进程入口
 */

import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, protocol, net } from 'electron'
import { join } from 'path'
import { existsSync, statSync } from 'fs'

// 导入新模块
import { registerAllIPC } from './ipc'
import { ConfigManager, CacheManager } from './store'
import { createUpdater } from './updater'
import { createLogger } from './logger'
import { GatewayManager } from './managers/GatewayManager'
import {
  WINDOW_DEFAULT_WIDTH,
  WINDOW_DEFAULT_HEIGHT,
  WINDOW_MIN_WIDTH,
  WINDOW_MIN_HEIGHT,
  UPDATE_CHECK_DELAY,
  CACHE_CLEANUP_INTERVAL
} from '../shared/constants'

const log = createLogger('Main')

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false

const isDev = !app.isPackaged
const gatewayManager = new GatewayManager(isDev)
const FALLBACK_TRAY_ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAACUSURBVDhPzZHbDYAgDEWZz2XcxLCDA/DJDrKCv85RH71aikUT4ocnuYmRe0qq7p903UC1oFLHksqgescq1wJFsEqcSInAMlGfnUFltJTFzxB5UPJyBpVRUp59AM3kjTOo77v7c4emFa6MFJZtRhivd1AZXZYct6e4PTcOUH+h+BZQBS0+B8odq1wG1TqWdAaVr3BuBazMVeaGQzEiAAAAAElFTkSuQmCC'

function resolvePreloadPath(): string {
  const candidates = [
    join(__dirname, '../preload/index.mjs'),
    join(__dirname, '../preload/index.js')
  ]
  const preloadPath = candidates.find((path) => existsSync(path)) ?? candidates[0]
  log.info(`Preload 路径: ${preloadPath}`)
  return preloadPath
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: WINDOW_DEFAULT_WIDTH,
    height: WINDOW_DEFAULT_HEIGHT,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    show: false,
    title: 'SuperClaw',
    autoHideMenuBar: true,
    webPreferences: {
      preload: resolvePreloadPath(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // 恢复窗口状态
  ConfigManager.restoreWindowState(mainWindow)

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    log.info('窗口已显示')
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
    // 如果是真正退出，让 close 事件继续
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function createTray(): void {
  const iconPath = join(__dirname, '../../resources/icon.png')
  const iconFromFile = existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : null
  const icon = iconFromFile && !iconFromFile.isEmpty()
    ? iconFromFile
    : nativeImage.createFromDataURL(FALLBACK_TRAY_ICON)
  tray = new Tray(icon.resize({ width: 16, height: 16 }))

  const contextMenu = Menu.buildFromTemplate([
    { label: '显示窗口', click: () => mainWindow?.show() },
    { type: 'separator' },
    { label: '检查更新', click: () => checkForUpdates() },
    { type: 'separator' },
    { label: '退出', click: () => {
      isQuitting = true
      app.quit()
    }}
  ])

  tray.setContextMenu(contextMenu)
  tray.setToolTip('SuperClaw')
  tray.on('click', () => mainWindow?.show())
  log.info('系统托盘已创建')
}


/**
 * 检查更新
 */
async function checkForUpdates(silent = false) {
  if (!mainWindow) return
  
  try {
    const updater = createUpdater(mainWindow)
    await updater.checkForUpdates(silent)
  } catch (error) {
    log.error('检查更新失败', error)
    if (!silent) {
      dialog.showErrorBox('检查更新失败', String(error))
    }
  }
}

function hasPackagedUpdateConfig(): boolean {
  return existsSync(join(process.resourcesPath, 'app-update.yml'))
}

// IPC Handlers
ipcMain.handle('gateway:start', async () => {
  if (gatewayManager.isRunning) return 'already running'
  await gatewayManager.start()
  return 'started'
})

ipcMain.handle('gateway:stop', async () => {
  await gatewayManager.stop()
  return 'stopped'
})

ipcMain.handle('gateway:status', () => {
  return gatewayManager.isRunning
})

ipcMain.handle(
  'gateway:rpc',
  async (_event, method: string, params: Record<string, unknown> = {}, timeoutMs?: number) => {
    if (typeof method !== 'string' || method.trim().length === 0) {
      throw new Error('Gateway RPC method 不能为空')
    }
    return gatewayManager.call(method.trim(), params, timeoutMs)
  }
)

ipcMain.handle('file:metadata', (_event, path: string) => {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
})

ipcMain.handle('dialog:open', async (_event, options: Electron.OpenDialogOptions) => {
  if (!mainWindow) {
    return null
  }
  const result = await dialog.showOpenDialog(mainWindow, options)
  return result.canceled ? null : result.filePaths
})

// 更新相关 IPC
ipcMain.handle('updater:check', async (_event, silent: boolean = true) => {
  if (!mainWindow) return
  const updater = createUpdater(mainWindow)
  await updater.checkForUpdates(silent)
})

ipcMain.handle('updater:download', async () => {
  if (!mainWindow) return
  const updater = createUpdater(mainWindow)
  await updater.downloadUpdate()
})

ipcMain.handle('updater:install', () => {
  if (!mainWindow) return
  const updater = createUpdater(mainWindow)
  updater.quitAndInstall()
})

// 注册自定义协议（需要在 app.whenReady 之前声明）
protocol.registerSchemesAsPrivileged([
  { scheme: 'safe-file', privileges: { supportFetchAPI: true, bypassCSP: false } }
])

app.whenReady().then(() => {
  log.info('应用启动')

  // 注册 safe-file 协议处理器，安全地提供本地文件访问
  protocol.handle('safe-file', (request) => {
    const filePath = decodeURIComponent(request.url.slice('safe-file://'.length))
    return net.fetch('file://' + filePath)
  })
  
  // 注册 IPC
  registerAllIPC()
  
  // 创建窗口
  createWindow()
  
  // 创建托盘
  createTray()
  
  // 启动 Gateway
  const gatewayConfig = ConfigManager.getGatewayConfig()
  if (gatewayConfig.autoStart) {
    gatewayManager.start().catch((err) => {
      log.error('Gateway 启动失败', err)
    })
  }

  // 检查并清理缓存
  CacheManager.checkAndCleanCache()

  // 定期清理缓存（每天一次）
  setInterval(() => {
    CacheManager.checkAndCleanCache()
  }, CACHE_CLEANUP_INTERVAL)

  // 检查更新（启动后延迟检查）
  setTimeout(() => {
    if (!isDev && mainWindow && hasPackagedUpdateConfig()) {
      checkForUpdates(true)
    }
  }, UPDATE_CHECK_DELAY)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
}).catch((err) => {
  log.error('应用启动失败', err)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    gatewayManager.stop()
    app.quit()
  }
})

app.on('before-quit', () => {
  isQuitting = true
  
  // 保存窗口状态
  if (mainWindow) {
    ConfigManager.saveWindowState(mainWindow)
  }
  
  gatewayManager.stop()
  log.info('应用退出')
})
