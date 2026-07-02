/**
 * Electron API 类型声明
 */

import type { CachedMessage, CachedSession, GatewayConfig, NotificationSettings, UpdateInfo, DownloadProgress } from '../../../shared/ipc-types'

export interface ElectronAPI {
  // Gateway 管理
  gateway: {
    start: () => Promise<string>
    stop: () => Promise<string>
    status: () => Promise<boolean>
    rpc: (method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<unknown>
  }

  // 文件操作
  getFileMetadata: (path: string) => Promise<number>

  // 对话框
  dialog: {
    open: (options: Electron.OpenDialogOptions) => Promise<string[] | null>
  }

  // 缓存管理
  cache: {
    getSessions: () => Promise<CachedSession[]>
    saveSession: (session: CachedSession) => Promise<void>
    deleteSession: (sessionKey: string) => Promise<void>
    getMessages: (sessionKey: string) => Promise<CachedMessage[]>
    saveMessages: (sessionKey: string, messages: CachedMessage[]) => Promise<void>
    appendMessage: (sessionKey: string, message: CachedMessage) => Promise<void>
    getLastSync: (sessionKey: string) => Promise<number>
    updateLastSync: (sessionKey: string) => Promise<void>
    getCurrentSession: () => Promise<string | null>
    setCurrentSession: (sessionKey: string | null) => Promise<void>
    clear: () => Promise<void>
    getSize: () => Promise<number>
    cleanOld: (keepCount: number) => Promise<void>
  }

  // 配置管理
  config: {
    getTheme: () => Promise<'light' | 'dark' | 'system'>
    setTheme: (theme: 'light' | 'dark' | 'system') => Promise<void>
    getLanguage: () => Promise<string>
    setLanguage: (language: string) => Promise<void>
    getGateway: () => Promise<GatewayConfig>
    setGateway: (config: GatewayConfig) => Promise<void>
    getNotifications: () => Promise<NotificationSettings>
    setNotifications: (settings: NotificationSettings) => Promise<void>
    getApiPort: () => Promise<number>
  }

  // 更新管理
  updater: {
    check: (silent?: boolean) => Promise<void>
    download: () => Promise<void>
    install: () => void
    onUpdateAvailable: (callback: (info: UpdateInfo) => void) => void
    onUpdateDownloaded: (callback: (info: UpdateInfo) => void) => void
    onDownloadProgress: (callback: (progress: DownloadProgress) => void) => void
  }
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
