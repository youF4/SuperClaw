/**
 * IPC 通信共享类型
 *
 * 主进程和渲染进程共享的类型定义
 */

// 缓存相关类型
export interface CachedMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: number
  attachments?: Array<{
    type: string
    name: string
    url: string
  }>
}

export interface CachedSession {
  key: string
  agentId?: string
  createdAt: number
  lastMessageAt?: number
  messageCount: number
  title?: string
}

// 配置相关类型
export interface GatewayConfig {
  host: string
  servicePort: number
  autoStart: boolean
}

export interface NotificationSettings {
  enabled: boolean
  sound: boolean
}

// 更新相关类型
export interface UpdateInfo {
  version: string
  releaseDate: string
  releaseNotes?: string
}

export interface DownloadProgress {
  percent: number
  bytesPerSecond: number
  transferred: number
  total: number
}
