/**
 * 日志系统
 * 
 * 使用 electron-log 实现日志记录和文件持久化
 */

import log from 'electron-log'
import { app } from 'electron'
import path from 'path'

// 配置日志
log.transports.file.level = 'info'
log.transports.console.level = 'debug'

// 日志文件路径（延迟初始化，避免模块加载时 app 未就绪）
log.transports.file.resolvePath = () => {
  const logPath = app.getPath('logs')
  return path.join(logPath, 'main.log')
}

// 日志格式
log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}] [{level}] {text}'

// 日志文件大小限制（10MB）
log.transports.file.maxSize = 10 * 1024 * 1024

// 日志文件数量限制
log.transports.file.archiveLog = (file) => {
  const info = path.parse(file)
  const date = new Date()
  const dateString = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  return path.join(info.dir, `${info.name}-${dateString}${info.ext}`)
}

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

/**
 * 创建带上下文的日志记录器
 * 每个实例持有独立 context 闭包，不会互相覆盖
 */
export const createLogger = (context: string) => {
  const makeLogFn = (level: LogLevel) => (message: string, ...args: any[]) => {
    if (level === 'error') {
      const error = args[0]
      if (error instanceof Error) {
        log.error(`[${context}] ${message}`, {
          message: error.message,
          stack: error.stack
        })
      } else {
        log.error(`[${context}] ${message}`, error)
      }
    } else {
      const fn = log[level] as (...args: unknown[]) => void
      fn(`[${context}] ${message}`, ...args)
    }
  }

  return {
    debug: makeLogFn('debug'),
    info: makeLogFn('info'),
    warn: makeLogFn('warn'),
    error: makeLogFn('error')
  }
}

export default log
