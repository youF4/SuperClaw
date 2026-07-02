/**
 * IPC 工具函数
 * 
 * 提供 IPC 调用的超时处理和错误处理
 */

/**
 * 带超时的 Promise 包装
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`操作超时（${ms}ms）`)), ms)
    )
  ])
}

interface IPCOptions {
  timeout?: number
  timeoutMessage?: string
  retries?: number
  retryDelay?: number
}

/**
 * IPC 调用包装器（带超时和重试）
 * 
 * 注意：第一个参数是工厂函数而非 Promise，确保重试时重新执行 IPC
 */
export async function callIPC<T>(
  factory: () => Promise<T>,
  options: IPCOptions = {}
): Promise<T> {
  const {
    timeout = 10000,
    retries = 0,
    retryDelay = 1000
  } = options

  let lastError: Error | null = null

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await withTimeout(factory(), timeout)
      return result
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))

      if (attempt < retries) {
        console.warn(`[IPC] 第 ${attempt + 1} 次重试... (${retryDelay}ms)`)
        await new Promise(resolve => setTimeout(resolve, retryDelay))
        continue
      }
    }
  }

  throw lastError || new Error('未知错误')
}

/**
 * 安全的 IPC 调用（不会抛出异常，返回 null）
 */
export async function safeCallIPC<T>(
  factory: () => Promise<T>,
  options?: IPCOptions
): Promise<T | null> {
  try {
    return await callIPC(factory, options)
  } catch (error) {
    console.error('[IPC] 调用失败:', error)
    return null
  }
}
