/**
 * 共享常量定义
 *
 * 主进程和渲染进程共享的常量，避免魔法数字散落各处
 */

// ═══════════════════════════════════════════════════
// 端口配置
// ═══════════════════════════════════════════════════

/** Gateway API 固定端口 */
export const GATEWAY_API_PORT = 22333

/** Gateway 内部服务默认端口 */
export const GATEWAY_SERVICE_PORT = 18789

// ═══════════════════════════════════════════════════
// 窗口配置
// ═══════════════════════════════════════════════════

/** 主窗口默认尺寸 */
export const WINDOW_DEFAULT_WIDTH = 1200
export const WINDOW_DEFAULT_HEIGHT = 800

/** 主窗口最小尺寸 */
export const WINDOW_MIN_WIDTH = 800
export const WINDOW_MIN_HEIGHT = 600

// ═══════════════════════════════════════════════════
// 超时配置（毫秒）
// ═══════════════════════════════════════════════════

/** IPC 默认超时 */
export const IPC_TIMEOUT_DEFAULT = 10000

/** IPC 短超时（简单读写） */
export const IPC_TIMEOUT_SHORT = 3000

/** IPC 长超时（列表/复杂操作） */
export const IPC_TIMEOUT_LONG = 5000

/** WebSocket 默认请求超时 */
export const WS_TIMEOUT_DEFAULT = 15000

/** WebSocket 握手超时 */
export const WS_TIMEOUT_HANDSHAKE = 10000

/** WebSocket 聊天发送超时 */
export const WS_TIMEOUT_CHAT_SEND = 60000

// ═══════════════════════════════════════════════════
// WebSocket 重连配置
// ═══════════════════════════════════════════════════

/** 初始重连延迟 */
export const WS_RECONNECT_DELAY_INITIAL = 1000

/** 最大重连延迟 */
export const WS_RECONNECT_DELAY_MAX = 30000

/** 最大 JSON 解析错误次数（超过则断开重连） */
export const WS_MAX_JSON_PARSE_ERRORS = 5

// ═══════════════════════════════════════════════════
// Gateway 进程管理
// ═══════════════════════════════════════════════════

/** Gateway 进程启动等待时间（ms） */
export const GATEWAY_STARTUP_WAIT = 30000

/** Gateway SIGTERM 超时（ms），超过则强制终止 */
export const GATEWAY_STOP_TIMEOUT = 5000

/** Gateway 最大自动重启次数 */
export const GATEWAY_MAX_RESTART_ATTEMPTS = 3

/** Gateway 重启延迟（ms） */
export const GATEWAY_RESTART_DELAY = 3000

// ═══════════════════════════════════════════════════
// 缓存配置
// ═══════════════════════════════════════════════════

/** 最大会话数 */
export const CACHE_MAX_SESSIONS = 50

/** 每个会话最大消息数 */
export const CACHE_MAX_MESSAGES_PER_SESSION = 1000

/** 缓存最大大小（MB） */
export const CACHE_MAX_SIZE_MB = 100

/** 消息后台同步间隔（ms） */
export const CACHE_SYNC_INTERVAL = 5 * 60 * 1000

// ═══════════════════════════════════════════════════
// UI 配置
// ═══════════════════════════════════════════════════

/** 通知显示时间（ms） */
export const NOTIFICATION_DURATION = 4000

/** 日志显示行数 */
export const LOG_DISPLAY_LINES = 200

/** 更新检查延迟（ms） */
export const UPDATE_CHECK_DELAY = 10000

/** 缓存清理周期（ms）—— 每天一次 */
export const CACHE_CLEANUP_INTERVAL = 24 * 60 * 60 * 1000

// ═══════════════════════════════════════════════════
// 版本信息
// ═══════════════════════════════════════════════════

/** 应用标识 */
export const APP_ID = 'superclaw'

/** 协议版本 */
export const WS_PROTOCOL_VERSION = 3

/** 客户端平台 */
export const CLIENT_PLATFORM = 'win32'

/** 客户端模式 */
export const CLIENT_MODE = 'webchat'
