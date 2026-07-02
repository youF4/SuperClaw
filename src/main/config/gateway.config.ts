/**
 * Gateway 配置
 * 
 * 声明式地定义 Gateway 行为
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { randomBytes } from 'crypto'

/**
 * Gateway 配置定义
 */
export const gatewayConfig = {
  /**
   * OpenClaw 目录
   */
  openclawDir: {
    dev: resolveDevOpenClawDir(),
    prod: join(process.resourcesPath, 'openclaw'),
    
    get: (isDev: boolean) => isDev 
      ? gatewayConfig.openclawDir.dev 
      : gatewayConfig.openclawDir.prod
  },

  /**
   * 状态目录
   */
  stateDir: {
    path: join(app.getPath('userData'), 'data', 'openclaw'),
    
    ensure: () => {
      mkdirSync(gatewayConfig.stateDir.path, { recursive: true })
      return gatewayConfig.stateDir.path
    }
  },

  /**
   * 嵌入式 Gateway 认证配置
   *
   * SuperClaw 使用独立 data-dir，启动前写入本地 token，渲染层通过主进程
   * IPC 代理访问 Gateway，不直接接触 token。
   */
  auth: {
    ensureToken: (stateDir: string) => {
      const configPath = join(stateDir, 'openclaw.json')
      const config = readJsonObject(configPath)
      const gateway = readObject(config.gateway)
      const auth = readObject(gateway.auth)
      const existingToken = typeof auth.token === 'string' && auth.token.trim()
        ? auth.token.trim()
        : undefined
      const token = existingToken ?? `superclaw-${randomBytes(24).toString('base64url')}`

      const nextConfig = {
        ...config,
        gateway: {
          ...gateway,
          auth: {
            ...auth,
            mode: 'token',
            token
          }
        }
      }

      writeFileSync(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`, 'utf-8')
      return token
    }
  },

  /**
   * Gateway 进程配置
   * process.port: OpenClaw Gateway API 端口（前端通过此端口与 Gateway 通信，固定值 22333）
   * defaults.servicePort: Gateway 内部服务端口（可配置，默认 18789），不要与 API 端口混淆
   */
  process: {
    command: 'openclaw.mjs',
    args: ['gateway', '--allow-unconfigured', '--port'],
    port: 22333,
    
    getArgs: () => [
      ...gatewayConfig.process.args,
      String(gatewayConfig.process.port)
    ],
    
    getEnv: (stateDir: string) => ({
      ...process.env,
      OPENCLAW_STATE_DIR: stateDir
    })
  },

  /**
   * 默认 Gateway 配置（用户可修改）
   * servicePort: Gateway 内部服务端口，不是 API 端口
   */
  defaults: {
    host: '127.0.0.1',
    servicePort: 18789,
    autoStart: true
  }
} as const

/**
 * Gateway 配置类型
 */
export type GatewayConfig = typeof gatewayConfig

function resolveDevOpenClawDir(): string {
  const candidates = [
    join(process.cwd(), 'openclaw-dist'),
    join(app.getAppPath(), 'openclaw-dist'),
    join(app.getAppPath(), '..', 'openclaw-dist')
  ]

  return candidates.find((dir) => existsSync(join(dir, 'openclaw.mjs'))) ?? candidates[0]
}

function readJsonObject(path: string): Record<string, unknown> {
  try {
    if (!existsSync(path)) return {}
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as unknown
    return readObject(parsed)
  } catch {
    return {}
  }
}

function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
