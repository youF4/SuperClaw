/**
 * Gateway 管理器（声明式）
 * 
 * 使用声明式配置管理 Gateway 进程
 */

import { fork, ChildProcess } from 'child_process'
import { join } from 'path'
import { dialog } from 'electron'
import { createLogger } from '../logger'
import { gatewayConfig } from '../config/gateway.config'
import { GatewayRpcClient } from './GatewayRpcClient'
import {
  GATEWAY_STARTUP_WAIT,
  GATEWAY_STOP_TIMEOUT,
  GATEWAY_MAX_RESTART_ATTEMPTS,
  GATEWAY_RESTART_DELAY
} from '../../shared/constants'

const log = createLogger('Gateway')

/**
 * Gateway 状态
 */
export type GatewayStatus = 'stopped' | 'starting' | 'running' | 'stopping' | 'error'

/**
 * Gateway 状态映射
 */
const statusMessages: Record<GatewayStatus, string> = {
  stopped: 'Gateway 已停止',
  starting: 'Gateway 启动中...',
  running: 'Gateway 运行中',
  stopping: 'Gateway 停止中...',
  error: 'Gateway 出错'
}

/**
 * Gateway 管理器
 */
export class GatewayManager {
  private process: ChildProcess | null = null
  private status: GatewayStatus = 'stopped'
  private isDev: boolean
  private restartAttempts = 0
  private maxRestartAttempts = GATEWAY_MAX_RESTART_ATTEMPTS
  private intentionalStop = false
  private rpcClient: GatewayRpcClient | null = null

  constructor(isDev: boolean) {
    this.isDev = isDev
  }

  /**
   * 状态（只读）
   */
  get Status(): GatewayStatus {
    return this.status
  }

  /**
   * 是否运行中
   */
  get isRunning(): boolean {
    return this.process !== null && !this.process.killed
  }

  /**
   * 启动 Gateway
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      log.warn('Gateway 已在运行')
      return
    }

    this.intentionalStop = false
    this.status = 'starting'
    log.info(statusMessages.starting)

    // 使用配置获取路径
    const openclawDir = gatewayConfig.openclawDir.get(this.isDev)
    const stateDir = gatewayConfig.stateDir.ensure()
    const token = gatewayConfig.auth.ensureToken(stateDir)
    const entryFile = join(openclawDir, gatewayConfig.process.command)
    this.rpcClient = new GatewayRpcClient(openclawDir, gatewayConfig.process.port, token)

    // 使用配置启动进程
    this.process = fork(entryFile, gatewayConfig.process.getArgs(), {
      cwd: openclawDir,
      env: gatewayConfig.process.getEnv(stateDir),
      stdio: 'pipe'
    })

    // 声明式事件处理
    this.setupProcessHandlers()

    this.restartAttempts = 0

    await this.waitForReady()
  }

  /**
   * 停止 Gateway
   */
  async stop(): Promise<void> {
    if (!this.process) {
      log.warn('Gateway 未运行')
      return
    }

    this.status = 'stopping'
    this.intentionalStop = true
    log.info(statusMessages.stopping)

    // 等待进程真正退出，避免与 start() 产生竞态条件
    const proc = this.process
    proc.kill('SIGTERM')

    await new Promise<void>((resolve) => {
      const exitTimer = setTimeout(() => {
        log.warn('Gateway 进程未响应 SIGTERM，强制终止')
        proc.kill('SIGKILL')
        resolve()
      }, GATEWAY_STOP_TIMEOUT)

      proc.on('exit', () => {
        clearTimeout(exitTimer)
        resolve()
      })
    })

    this.process = null
    this.rpcClient = null
    this.status = 'stopped'
    log.info(statusMessages.stopped)
  }

  /**
   * 重启 Gateway
   */
  async restart(): Promise<void> {
    await this.stop()
    await this.start()
  }

  /**
   * 调用 Gateway RPC。若 Gateway 未运行，则先启动。
   */
  async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs?: number
  ): Promise<T> {
    if (!this.isRunning) {
      await this.start()
    } else if (this.status !== 'running') {
      await this.waitForReady()
    }
    if (!this.rpcClient) {
      throw new Error('Gateway RPC 客户端未初始化')
    }
    return this.rpcClient.call<T>(method, params, timeoutMs)
  }

  /**
   * 设置进程事件处理器（声明式）
   */
  private setupProcessHandlers(): void {
    if (!this.process) return

    // 使用对象映射替代 if-else
    const handlers = {
      stdout: (data: Buffer) => log.info(`[openclaw] ${data.toString().trim()}`),
      stderr: (data: Buffer) => log.error(`[openclaw] ${data.toString().trim()}`),
      exit: (code: number | null) => {
        this.process = null
        this.rpcClient = null
        log.warn(`Gateway 已退出，退出码: ${code}`)

        if (this.intentionalStop || this.status === 'stopping') {
          this.status = 'stopped'
          return
        }

        // 非正常退出时自动重启
        if (code !== 0 && code !== null) {
          if (this.restartAttempts < this.maxRestartAttempts) {
            this.restartAttempts++
            log.info(`尝试重启 Gateway (${this.restartAttempts}/${this.maxRestartAttempts})`)

            setTimeout(async () => {
              try {
                await this.start()
              } catch (error) {
                log.error('Gateway 重启失败', error)
              }
            }, GATEWAY_RESTART_DELAY)
          } else {
            this.status = 'error'
            log.error('Gateway 多次崩溃，无法自动恢复')
            dialog.showErrorBox(
              'Gateway 崩溃',
              'Gateway 进程多次崩溃，无法自动恢复。请重启应用。'
            )
          }
        } else {
          this.status = 'stopped'
        }
      },
      error: (err: Error) => {
        this.status = 'error'
        log.error('Gateway 进程错误', err)
      }
    }

    // 声明式绑定
    this.process.stdout?.on('data', handlers.stdout)
    this.process.stderr?.on('data', handlers.stderr)
    this.process.on('exit', handlers.exit)
    this.process.on('error', handlers.error)
  }

  private async waitForReady(): Promise<void> {
    const deadline = Date.now() + GATEWAY_STARTUP_WAIT
    let lastError: unknown

    while (Date.now() < deadline) {
      if (!this.process) {
        this.status = 'error'
        throw new Error('Gateway 进程启动后立即退出')
      }

      try {
        await this.rpcClient?.call('health', {}, 5000)
        this.status = 'running'
        log.info(statusMessages.running)
        return
      } catch (error) {
        lastError = error
        await new Promise(resolve => setTimeout(resolve, 500))
      }
    }

    this.status = 'error'
    throw new Error(`Gateway 启动超时: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
  }
}
