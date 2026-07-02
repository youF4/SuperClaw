/**
 * SuperClaw 全局配置
 */

import { safeCallIPC } from './ipc'
import { GATEWAY_API_PORT } from '../../../shared/constants'

/** Gateway 默认 API 端口（重新导出，兼容旧代码） */
export const DEFAULT_GATEWAY_API_PORT = GATEWAY_API_PORT

/** Gateway 默认 HTTP API 地址 */
export const DEFAULT_GATEWAY_HTTP_URL = `http://127.0.0.1:${DEFAULT_GATEWAY_API_PORT}`

/** Gateway 默认 WebSocket 地址 */
export const DEFAULT_GATEWAY_WS_URL = `ws://127.0.0.1:${DEFAULT_GATEWAY_API_PORT}/ws`

/** Gateway 健康检查超时时间（秒） */
export const GATEWAY_HEALTH_TIMEOUT = 10

/** 重连基础延迟（毫秒） */
export const WS_RECONNECT_BASE_DELAY = 1000

/** 重连最大延迟（毫秒） */
export const WS_RECONNECT_MAX_DELAY = 30000

/** 缓存：API 端口 */
let _cachedApiPort: number | null = null

/**
 * 获取 Gateway API 端口
 * 优先从主进程配置读取，失败时使用默认值 22333
 */
export async function getGatewayApiPort(): Promise<number> {
  if (_cachedApiPort !== null) return _cachedApiPort
  const port = await safeCallIPC(() => window.electronAPI.config.getApiPort(), { timeout: 2000 })
  _cachedApiPort = port ?? DEFAULT_GATEWAY_API_PORT
  return _cachedApiPort
}

/**
 * 获取 Gateway HTTP API 地址
 */
export async function getGatewayHttpUrl(): Promise<string> {
  const port = await getGatewayApiPort()
  return `http://127.0.0.1:${port}`
}

/**
 * 获取 Gateway WebSocket 地址
 */
export async function getGatewayWsUrl(): Promise<string> {
  const port = await getGatewayApiPort()
  return `ws://127.0.0.1:${port}/ws`
}
