/**
 * IPC 处理 - 缓存
 */

import { ipcMain } from 'electron'
import { CacheManager, CachedMessage, CachedSession } from '../store'
import { createLogger } from '../logger'

const log = createLogger('IPC-Cache')

/**
 * 安全的 IPC handler 包装器
 * 统一处理异常，避免未捕获的 rejection
 */
function safeHandler<T extends (...args: unknown[]) => unknown>(handler: T): T {
  return ((...args: unknown[]) => {
    try {
      return handler(...args)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error(`IPC 处理错误: ${msg}`)
      throw error
    }
  }) as T
}

/**
 * 注册缓存相关 IPC 处理
 */
export function registerCacheIPC() {
  // 获取会话列表
  ipcMain.handle('cache:get-sessions', safeHandler(() => {
    log.debug('获取会话列表')
    return CacheManager.getSessions()
  }))

  // 保存会话
  ipcMain.handle('cache:save-session', safeHandler((_, session: CachedSession) => {
    log.debug(`保存会话: ${session.key}`)
    CacheManager.saveSession(session)
  }))

  // 删除会话
  ipcMain.handle('cache:delete-session', safeHandler((_, sessionKey: string) => {
    log.debug(`删除会话: ${sessionKey}`)
    CacheManager.deleteSession(sessionKey)
  }))

  // 获取消息历史
  ipcMain.handle('cache:get-messages', safeHandler((_, sessionKey: string) => {
    log.debug(`获取消息历史: ${sessionKey}`)
    return CacheManager.getMessages(sessionKey)
  }))

  // 保存消息历史
  ipcMain.handle('cache:save-messages', safeHandler((_, sessionKey: string, messages: CachedMessage[]) => {
    log.debug(`保存消息历史: ${sessionKey} (${messages.length} 条)`)
    CacheManager.saveMessages(sessionKey, messages)
  }))

  // 追加消息
  ipcMain.handle('cache:append-message', safeHandler((_, sessionKey: string, message: CachedMessage) => {
    log.debug(`追加消息: ${sessionKey} - ${message.id}`)
    CacheManager.appendMessage(sessionKey, message)
  }))

  // 获取最后同步时间
  ipcMain.handle('cache:get-last-sync', safeHandler((_, sessionKey: string) => {
    return CacheManager.getLastSyncAt(sessionKey)
  }))

  // 更新最后同步时间
  ipcMain.handle('cache:update-last-sync', safeHandler((_, sessionKey: string) => {
    CacheManager.updateLastSyncAt(sessionKey)
  }))

  // 获取当前会话
  ipcMain.handle('cache:get-current-session', safeHandler(() => {
    return CacheManager.getCurrentSessionKey()
  }))

  // 设置当前会话
  ipcMain.handle('cache:set-current-session', safeHandler((_, sessionKey: string | null) => {
    CacheManager.setCurrentSessionKey(sessionKey)
  }))

  // 清空缓存
  ipcMain.handle('cache:clear', safeHandler(() => {
    log.info('清空缓存')
    CacheManager.clear()
  }))

  // 获取缓存大小
  ipcMain.handle('cache:get-size', safeHandler(() => {
    return CacheManager.getCacheSize()
  }))

  // 清理旧缓存
  ipcMain.handle('cache:clean-old', safeHandler((_, keepCount: number) => {
    log.info(`清理旧缓存，保留 ${keepCount} 个会话`)
    CacheManager.cleanOldCache(keepCount)
  }))

  log.info('缓存 IPC 已注册')
}
