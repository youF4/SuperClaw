/**
 * OpenClaw Gateway RPC client for the Electron main process.
 *
 * Renderer code talks to this through IPC so the browser side does not need to
 * know Gateway auth tokens or reproduce OpenClaw's WebSocket handshake.
 */

import { join } from 'path'
import { pathToFileURL } from 'url'
import { createLogger } from '../logger'

const log = createLogger('GatewayRPC')

type GatewayRpcModule = {
  callGatewayFromCliRuntime: (
    method: string,
    opts: {
      url: string
      token: string
      json: true
      timeout: number
    },
    params?: Record<string, unknown>,
    extra?: {
      progress?: boolean
      clientName?: string
      mode?: string
    }
  ) => Promise<unknown>
}

export class GatewayRpcClient {
  private modulePromise: Promise<GatewayRpcModule> | null = null

  constructor(
    private readonly openclawDir: string,
    private readonly port: number,
    private readonly token: string
  ) {}

  async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15000
  ): Promise<T> {
    const rpc = await this.loadModule()
    const result = await rpc.callGatewayFromCliRuntime(
      method,
      {
        url: `ws://127.0.0.1:${this.port}`,
        token: this.token,
        json: true,
        timeout: timeoutMs
      },
      params,
      {
        progress: false,
        clientName: 'gateway-client',
        mode: 'backend'
      }
    )
    return result as T
  }

  private async loadModule(): Promise<GatewayRpcModule> {
    if (!this.modulePromise) {
      const modulePath = join(this.openclawDir, 'dist', 'gateway-rpc.runtime.js')
      log.info(`加载 OpenClaw RPC 模块: ${modulePath}`)
      this.modulePromise = import(pathToFileURL(modulePath).href) as Promise<GatewayRpcModule>
    }
    return this.modulePromise
  }
}
