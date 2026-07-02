/**
 * 前端缓存与配置工具
 *
 * 封装 electronAPI，提供统一的 IPC 调用接口
 */

import type { CachedMessage, CachedSession } from '../../main/store'
import type { NotificationSettings } from '../../../shared/ipc-types'
import { callIPC } from './ipc'

/**
 * 缓存工具
 */
export const cache = {
  async getSessions(): Promise<CachedSession[]> {
    return callIPC(() => window.electronAPI.cache.getSessions(), { timeout: 5000 })
  },

  async saveSession(session: CachedSession): Promise<void> {
    return callIPC(() => window.electronAPI.cache.saveSession(session), { timeout: 3000 })
  },

  async deleteSession(sessionKey: string): Promise<void> {
    return callIPC(() => window.electronAPI.cache.deleteSession(sessionKey), { timeout: 3000 })
  },

  async getMessages(sessionKey: string): Promise<CachedMessage[]> {
    return callIPC(() => window.electronAPI.cache.getMessages(sessionKey), { timeout: 5000 })
  },

  async saveMessages(sessionKey: string, messages: CachedMessage[]): Promise<void> {
    return callIPC(() => window.electronAPI.cache.saveMessages(sessionKey, messages), { timeout: 5000 })
  },

  async appendMessage(sessionKey: string, message: CachedMessage): Promise<void> {
    return callIPC(() => window.electronAPI.cache.appendMessage(sessionKey, message), { timeout: 3000 })
  },

  async getLastSync(sessionKey: string): Promise<number> {
    return callIPC(() => window.electronAPI.cache.getLastSync(sessionKey), { timeout: 3000 })
  },

  async updateLastSync(sessionKey: string): Promise<void> {
    return callIPC(() => window.electronAPI.cache.updateLastSync(sessionKey), { timeout: 3000 })
  },

  async getCurrentSession(): Promise<string | null> {
    return callIPC(() => window.electronAPI.cache.getCurrentSession(), { timeout: 3000 })
  },

  async setCurrentSession(sessionKey: string | null): Promise<void> {
    return callIPC(() => window.electronAPI.cache.setCurrentSession(sessionKey), { timeout: 3000 })
  },

  async clear(): Promise<void> {
    return callIPC(() => window.electronAPI.cache.clear(), { timeout: 5000 })
  },

  async getSize(): Promise<number> {
    return callIPC(() => window.electronAPI.cache.getSize(), { timeout: 3000 })
  },

  async cleanOld(keepCount: number = 10): Promise<void> {
    return callIPC(() => window.electronAPI.cache.cleanOld(keepCount), { timeout: 5000 })
  }
}

/**
 * 配置工具
 */
export const config = {
  async getTheme(): Promise<'light' | 'dark' | 'system'> {
    return callIPC(() => window.electronAPI.config.getTheme(), { timeout: 3000 })
  },

  async setTheme(theme: 'light' | 'dark' | 'system'): Promise<void> {
    return callIPC(() => window.electronAPI.config.setTheme(theme), { timeout: 3000 })
  },

  async getLanguage(): Promise<string> {
    return callIPC(() => window.electronAPI.config.getLanguage(), { timeout: 3000 })
  },

  async setLanguage(language: string): Promise<void> {
    return callIPC(() => window.electronAPI.config.setLanguage(language), { timeout: 3000 })
  },

  async getGateway() {
    return callIPC(() => window.electronAPI.config.getGateway(), { timeout: 3000 })
  },

  async setGateway(gateway: { host: string; servicePort: number; autoStart: boolean }): Promise<void> {
    return callIPC(() => window.electronAPI.config.setGateway(gateway), { timeout: 3000 })
  },

  async getApiPort(): Promise<number> {
    return callIPC(() => window.electronAPI.config.getApiPort(), { timeout: 3000 })
  },

  async getNotifications() {
    return callIPC(() => window.electronAPI.config.getNotifications(), { timeout: 3000 })
  },

  async setNotifications(settings: NotificationSettings): Promise<void> {
    return callIPC(() => window.electronAPI.config.setNotifications(settings), { timeout: 3000 })
  }
}
