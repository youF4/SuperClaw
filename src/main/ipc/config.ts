/**
 * IPC 处理 - 配置
 */

import { ipcMain } from 'electron'
import { ConfigManager } from '../store'
import { createLogger } from '../logger'

const log = createLogger('IPC-Config')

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
 * 注册配置相关 IPC 处理
 */
export function registerConfigIPC() {
  // 获取主题
  ipcMain.handle('config:get-theme', safeHandler(() => {
    return ConfigManager.getTheme()
  }))

  // 设置主题
  ipcMain.handle('config:set-theme', safeHandler((_, theme: 'light' | 'dark' | 'system') => {
    log.info(`设置主题: ${theme}`)
    ConfigManager.setTheme(theme)
  }))

  // 获取语言
  ipcMain.handle('config:get-language', safeHandler(() => {
    return ConfigManager.getLanguage()
  }))

  // 设置语言
  ipcMain.handle('config:set-language', safeHandler((_, language: string) => {
    log.info(`设置语言: ${language}`)
    ConfigManager.setLanguage(language)
  }))

  // 获取 Gateway 配置
  ipcMain.handle('config:get-gateway', safeHandler(() => {
    return ConfigManager.getGatewayConfig()
  }))

  // 设置 Gateway 配置
  ipcMain.handle('config:set-gateway', safeHandler((_, config: { host?: string; servicePort?: number; autoStart?: boolean }) => {
    log.info('更新 Gateway 配置')
    ConfigManager.setGatewayConfig(config)
  }))

  // 获取 Gateway API 端口（固定值 22333，前端动态读取）
  ipcMain.handle('config:get-api-port', safeHandler(() => {
    return ConfigManager.getApiPort()
  }))

  // 获取通知设置
  ipcMain.handle('config:get-notifications', safeHandler(() => {
    return ConfigManager.getNotificationSettings()
  }))

  // 设置通知
  ipcMain.handle('config:set-notifications', safeHandler((_, settings: { enabled?: boolean; sound?: boolean }) => {
    log.info('更新通知设置')
    ConfigManager.setNotificationSettings(settings)
  }))

  log.info('配置 IPC 已注册')
}
