/**
 * 本地持久化存储
 * 
 * 使用 electron-store 实现配置和缓存的本地持久化
 */

import Store from 'electron-store'
import type { BrowserWindow } from 'electron'
import { createLogger } from './logger'
import type { CachedMessage, CachedSession } from '../shared/ipc-types'

const cacheLog = createLogger('Cache')

// 重新导出共享类型，供其他模块使用
export type { CachedMessage, CachedSession } from '../shared/ipc-types'

// 缓存存储结构
interface CacheSchema {
  sessions: Record<string, CachedSession>
  messages: Record<string, CachedMessage[]>
  lastSyncAt: Record<string, number>
  currentSessionKey: string | null
}

// 配置存储结构
interface ConfigSchema {
  theme: 'light' | 'dark' | 'system'
  language: string
  gateway: {
    host: string
    /** Gateway 内部服务端口（非 API 端口，API 端口固定为 22333） */
    servicePort: number
    autoStart: boolean
  }
  window: {
    width: number
    height: number
    x?: number
    y?: number
    isMaximized: boolean
  }
  notifications: {
    enabled: boolean
    sound: boolean
  }
  lastCheckUpdateAt: number
}

// 创建缓存存储
export const cacheStore = new Store<CacheSchema>({
  name: 'cache',
  defaults: {
    sessions: {},
    messages: {},
    lastSyncAt: {},
    currentSessionKey: null
  }
})

// 创建配置存储
export const configStore = new Store<ConfigSchema>({
  name: 'config',
  defaults: {
    theme: 'system',
    language: 'zh-CN',
    gateway: {
      host: '127.0.0.1',
      servicePort: 18789,
      autoStart: true
    },
    window: {
      width: 1200,
      height: 800,
      isMaximized: false
    },
    notifications: {
      enabled: true,
      sound: true
    },
    lastCheckUpdateAt: 0
  }
})

/**
 * 缓存管理器
 */
export class CacheManager {
  static getSessions(): CachedSession[] {
    const sessions = cacheStore.get('sessions')
    return Object.values(sessions).sort((a, b) => 
      (b.lastMessageAt || b.createdAt) - (a.lastMessageAt || a.createdAt)
    )
  }

  static saveSession(session: CachedSession) {
    cacheStore.set(`sessions.${session.key}`, session)
  }

  static deleteSession(sessionKey: string) {
    cacheStore.delete(`sessions.${sessionKey}`)
    cacheStore.delete(`messages.${sessionKey}`)
    cacheStore.delete(`lastSyncAt.${sessionKey}`)
  }

  static getMessages(sessionKey: string): CachedMessage[] {
    return cacheStore.get(`messages.${sessionKey}`) || []
  }

  static saveMessages(sessionKey: string, messages: CachedMessage[]) {
    cacheStore.set(`messages.${sessionKey}`, messages)
    const session = cacheStore.get(`sessions.${sessionKey}`)
    if (session) {
      session.messageCount = messages.length
      session.lastMessageAt = messages.length > 0
        ? messages[messages.length - 1].createdAt
        : undefined
      cacheStore.set(`sessions.${sessionKey}`, session)
    }
  }

  static appendMessage(sessionKey: string, message: CachedMessage) {
    const messages = this.getMessages(sessionKey)
    if (messages.some(m => m.id === message.id)) return
    messages.push(message)
    this.saveMessages(sessionKey, messages)
  }

  static getLastSyncAt(sessionKey: string): number {
    return cacheStore.get(`lastSyncAt.${sessionKey}`) || 0
  }

  static updateLastSyncAt(sessionKey: string) {
    cacheStore.set(`lastSyncAt.${sessionKey}`, Date.now())
  }

  static getCurrentSessionKey(): string | null {
    return cacheStore.get('currentSessionKey')
  }

  static setCurrentSessionKey(sessionKey: string | null) {
    cacheStore.set('currentSessionKey', sessionKey)
  }

  static clear() {
    cacheStore.clear()
  }

  /**
   * 获取缓存大小（字节）
   * 使用估算避免全量 JSON.stringify
   */
  static getCacheSize(): number {
    const messages = cacheStore.get('messages') as Record<string, unknown[]>
    const sessions = cacheStore.get('sessions')

    const totalMessages = Object.values(messages).reduce(
      (sum, msgs) => sum + msgs.length, 0
    )
    const totalSessions = Object.keys(sessions).length

    // 消息 ~1KB/条，会话 ~100B/个
    return (totalMessages * 1024) + (totalSessions * 100)
  }

  /**
   * 获取缓存大小（MB）
   */
  static getCacheSizeMB(): number {
    return this.getCacheSize() / (1024 * 1024)
  }

  static cleanOldCache(keepCount: number = 10) {
    const sessions = this.getSessions()
    if (sessions.length <= keepCount) return
    const toDelete = sessions.slice(keepCount)
    for (const session of toDelete) {
      this.deleteSession(session.key)
    }
  }

  static checkAndCleanCache() {
    const sessions = this.getSessions()
    const messages = cacheStore.get('messages') as Record<string, CachedMessage[]>
    let cleaned = false

    // 清理过期会话（最多保留 50 个）
    if (sessions.length > this.MAX_SESSIONS) {
      const sorted = [...sessions].sort(
        (a, b) => (a.lastMessageAt || 0) - (b.lastMessageAt || 0)
      )
      const toDelete = sorted.slice(0, sessions.length - this.MAX_SESSIONS)
      for (const session of toDelete) {
        this.deleteSession(session.key)
      }
      cleaned = true
      cacheLog.info(`清理了 ${toDelete.length} 个旧会话`)
    }

    // 清理每个会话的消息（最多 1000 条）
    for (const [sessionKey, msgs] of Object.entries(messages)) {
      if (msgs.length > this.MAX_MESSAGES_PER_SESSION) {
        messages[sessionKey] = msgs.slice(-this.MAX_MESSAGES_PER_SESSION)
        cleaned = true
      }
    }

    if (cleaned) {
      cacheStore.set('messages', messages)
      cacheLog.info('缓存清理完成')
    }

    // 检查缓存大小（最大 100MB）
    const sizeMB = this.getCacheSizeMB()
    if (sizeMB > this.MAX_CACHE_SIZE_MB) {
      cacheLog.warn(`缓存大小 ${sizeMB.toFixed(2)}MB 超过限制 ${this.MAX_CACHE_SIZE_MB}MB`)
      this.cleanOldCache(Math.floor(this.MAX_SESSIONS / 2))
    }
  }

  private static MAX_SESSIONS = 50
  private static MAX_MESSAGES_PER_SESSION = 1000
  private static MAX_CACHE_SIZE_MB = 100
}

/**
 * 配置管理器
 */
export class ConfigManager {
  static getTheme(): 'light' | 'dark' | 'system' {
    return configStore.get('theme')
  }

  static setTheme(theme: 'light' | 'dark' | 'system') {
    configStore.set('theme', theme)
  }

  static getLanguage(): string {
    return configStore.get('language')
  }

  static setLanguage(language: string) {
    configStore.set('language', language)
  }

  static getGatewayConfig() {
    const cfg = configStore.get('gateway')
    // 兼容旧配置：如果存的是 port 而不是 servicePort，自动转换
    if (cfg && 'port' in cfg && !('servicePort' in cfg)) {
      const oldCfg = cfg as { host: string; port: number; autoStart: boolean }
      return { host: oldCfg.host, servicePort: oldCfg.port, autoStart: oldCfg.autoStart }
    }
    return cfg
  }

  static setGatewayConfig(config: Partial<{ host: string; servicePort: number; autoStart: boolean }>) {
    const current = this.getGatewayConfig()
    configStore.set('gateway', { ...current, ...config })
  }

  static getApiPort(): number {
    return 22333 // OpenClaw Gateway API 端口，固定值
  }

  static getWindowState() {
    return configStore.get('window')
  }

  static saveWindowState(window: BrowserWindow) {
    const bounds = window.getBounds()
    const isMaximized = window.isMaximized()
    configStore.set('window', {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized
    })
  }

  static restoreWindowState(window: BrowserWindow) {
    const state = this.getWindowState()
    if (state.x !== undefined && state.y !== undefined) {
      window.setPosition(state.x, state.y)
    }
    window.setSize(state.width, state.height)
    if (state.isMaximized) {
      window.maximize()
    }
  }

  static getNotificationSettings() {
    return configStore.get('notifications')
  }

  static setNotificationSettings(settings: Partial<ConfigSchema['notifications']>) {
    const current = this.getNotificationSettings()
    configStore.set('notifications', { ...current, ...settings })
  }

  static getLastCheckUpdateAt(): number {
    return configStore.get('lastCheckUpdateAt')
  }

  static updateLastCheckUpdateAt() {
    configStore.set('lastCheckUpdateAt', Date.now())
  }
}
