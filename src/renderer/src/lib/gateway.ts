/**
 * OpenClaw Gateway API 客户端
 * 通过 Electron 主进程 IPC 与 Gateway 通信
 */

export interface GatewayResponse<T = unknown> {
  ok: boolean
  result?: T
  error?: string
}

/**
 * 带重试的 Gateway API 调用
 */
export async function callGateway<T = unknown>(
  method: string,
  params?: Record<string, unknown>,
  options: { retries?: number; retryDelay?: number; timeoutMs?: number } = {}
): Promise<GatewayResponse<T>> {
  const { retries = 2, retryDelay = 1000, timeoutMs } = options
  let lastError: string | undefined

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const api = window.electronAPI?.gateway
      if (!api?.rpc) {
        return { ok: false, error: 'Gateway IPC 不可用' }
      }
      const result = await api.rpc(method, params || {}, timeoutMs)
      return { ok: true, result: result as T }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Network error'
      
      // 还有重试机会，等待后重试
      if (attempt < retries) {
        console.warn(`[Gateway] ${method} 失败，${retryDelay}ms 后重试 (${attempt + 1}/${retries})`)
        await new Promise(resolve => setTimeout(resolve, retryDelay))
        continue
      }
    }
  }

  // 所有重试都失败
  return { ok: false, error: lastError || 'Unknown error' }
}

function unsupportedGatewayMethod<T = never>(method: string): Promise<GatewayResponse<T>> {
  return Promise.resolve({
    ok: false,
    error: `${method} 当前内置 OpenClaw Gateway 不支持`
  })
}

async function patchConfig(patch: unknown): Promise<GatewayResponse<Record<string, unknown>>> {
  const snapshot = await callGateway<Record<string, unknown>>('config.get')
  if (!snapshot.ok) {
    return { ok: false, error: snapshot.error || '读取配置失败' }
  }

  const baseHash = readString((snapshot.result as { hash?: unknown; baseHash?: unknown } | undefined)?.hash)
    || readString((snapshot.result as { hash?: unknown; baseHash?: unknown } | undefined)?.baseHash)
  return callGateway<Record<string, unknown>>(
    'config.patch',
    {
      raw: JSON.stringify(patch, null, 2),
      ...(baseHash ? { baseHash } : {})
    },
    { retries: 0, timeoutMs: 30000 }
  )
}

async function setConfig(config: unknown): Promise<GatewayResponse<Record<string, unknown>>> {
  const snapshot = await callGateway<Record<string, unknown>>('config.get')
  if (!snapshot.ok) {
    return { ok: false, error: snapshot.error || '读取配置失败' }
  }

  const baseHash = readString((snapshot.result as { hash?: unknown; baseHash?: unknown } | undefined)?.hash)
    || readString((snapshot.result as { hash?: unknown; baseHash?: unknown } | undefined)?.baseHash)
  return callGateway<Record<string, unknown>>(
    'config.set',
    {
      raw: JSON.stringify(config, null, 2),
      ...(baseHash ? { baseHash } : {})
    },
    { retries: 0, timeoutMs: 30000 }
  )
}

async function setExecApprovals(config: unknown): Promise<GatewayResponse<Record<string, unknown>>> {
  const snapshot = await callGateway<Record<string, unknown>>('exec.approvals.get')
  if (!snapshot.ok) {
    return { ok: false, error: snapshot.error || '读取执行审批配置失败' }
  }

  const snapshotResult = snapshot.result as { hash?: unknown } | undefined
  const baseHash = readString(snapshotResult?.hash)
  const candidate = config && typeof config === 'object' && !Array.isArray(config) && 'file' in config
    ? (config as Record<string, unknown>).file
    : config

  return callGateway<Record<string, unknown>>(
    'exec.approvals.set',
    {
      file: candidate,
      ...(baseHash ? { baseHash } : {})
    },
    { retries: 0, timeoutMs: 30000 }
  )
}

/**
 * Gateway API 方法封装
 */
export const gatewayApi = {
  // 健康检查
  health: () => callGateway('health'),

  // 聊天
  chat: {
    send: (sessionId: string, message: string) =>
      callGateway('chat.send', { sessionKey: sessionId, message }, { timeoutMs: 120000, retries: 0 }),
    history: async (sessionId: string, limit = 50) => {
      const response = await callGateway<Record<string, unknown>>('chat.history', { sessionKey: sessionId, limit })
      if (response.ok) {
        response.result = normalizeMessages(response.result) as Record<string, unknown>
      }
      return response as GatewayResponse<unknown[]>
    },
    abort: (sessionId: string) =>
      callGateway('chat.abort', { sessionKey: sessionId }),
  },

  // 会话
  sessions: {
    list: async () => {
      const response = await callGateway<Record<string, unknown>>('sessions.list', { includeDerivedTitles: true })
      if (response.ok) {
        response.result = normalizeSessionsList(response.result) as Record<string, unknown>
      }
      return response as GatewayResponse<unknown[]>
    },
    create: async (agentId?: string) => {
      const response = await callGateway<Record<string, unknown>>('sessions.create', agentId ? { agentId } : {})
      if (response.ok) {
        response.result = normalizeSession(response.result) as Record<string, unknown>
      }
      return response
    },
    delete: (sessionId: string) =>
      callGateway('sessions.delete', { key: sessionId }),
    reset: (sessionId: string) =>
      callGateway('sessions.reset', { key: sessionId }),
    compact: (sessionId: string) =>
      callGateway('sessions.compact', { key: sessionId }),
    describe: (sessionKey: string) =>
      callGateway('sessions.describe', { key: sessionKey }),
    preview: (sessionKey: string, limit = 10) =>
      callGateway('sessions.preview', { key: sessionKey, limit }),
  },

  // 通道
  channels: {
    status: () => callGateway('channels.status'),
    start: (channelId: string, accountId?: string) =>
      callGateway('channels.start', { channel: channelId, ...(accountId ? { accountId } : {}) }),
    stop: (channelId: string, accountId?: string) =>
      callGateway('channels.stop', { channel: channelId, ...(accountId ? { accountId } : {}) }),
    logout: (channelId: string, accountId?: string) =>
      callGateway('channels.logout', { channel: channelId, ...(accountId ? { accountId } : {}) }),
  },

  // 模型
  models: {
    list: () => callGateway('models.list'),
    authStatus: () => callGateway('models.authStatus'),
  },

  // 技能
  skills: {
    status: () => callGateway('skills.status'),
    search: (query: string) =>
      callGateway('skills.search', { query, limit: 20 }),
    detail: (skillId: string) =>
      callGateway('skills.detail', { slug: skillId }),
    install: (skillId: string) =>
      callGateway('skills.install', { source: 'clawhub', slug: skillId }),
    update: (skillId: string) =>
      callGateway('skills.update', { skillKey: skillId }),
    uninstall: (skillId: string) =>
      unsupportedGatewayMethod('skills.uninstall'),
    bins: () => callGateway('skills.bins'),
  },

  // Cron
  cron: {
    list: () => callGateway('cron.list', { includeDisabled: true }),
    status: () => callGateway('cron.status'),
    add: (job: unknown) =>
      callGateway('cron.add', job as Record<string, unknown>),
    update: (jobId: string, job: unknown) =>
      callGateway('cron.update', { id: jobId, patch: job }),
    remove: (jobId: string) =>
      callGateway('cron.remove', { id: jobId }),
    run: (jobId: string) =>
      callGateway('cron.run', { id: jobId }),
    runs: (jobId: string) =>
      callGateway('cron.runs', { id: jobId }),
  },

  // Agents
  agents: {
    list: () => callGateway('agents.list'),
    create: (config: unknown) =>
      callGateway('agents.create', config as Record<string, unknown>),
    update: (agentId: string, config: unknown) =>
      callGateway('agents.update', { agentId, ...(config as Record<string, unknown>) }),
    delete: (agentId: string) =>
      callGateway('agents.delete', { agentId }),
    files: {
      list: (agentId: string) =>
        callGateway('agents.files.list', { agentId }),
      get: (agentId: string, path: string) =>
        callGateway('agents.files.get', { agentId, name: path }),
      set: (agentId: string, path: string, content: string) =>
        callGateway('agents.files.set', { agentId, name: path, content }),
      delete: (agentId: string, path: string) =>
        unsupportedGatewayMethod('agents.files.delete'),
    },
  },

  // 配置
  config: {
    get: () => callGateway('config.get'),
    set: (config: unknown) =>
      setConfig(config),
    patch: (patch: unknown) =>
      patchConfig(patch),
    schema: () => callGateway('config.schema'),
    schemaLookup: (path: string) =>
      callGateway('config.schema.lookup', { path }),
  },

  // 用量统计
  usage: {
    status: () => callGateway('usage.status'),
    cost: () => callGateway('usage.cost'),
  },

  // 日志
  logs: {
    tail: (lines = 100) =>
      callGateway('logs.tail', { limit: lines }),
  },

  // ========================================
  // Phase 1: 记忆管理 (Memory / Doctor)
  // ========================================
  doctor: {
    memory: {
      status: () => callGateway('doctor.memory.status'),
      dreamDiary: () => callGateway('doctor.memory.dreamDiary'),
      resetDreamDiary: () => callGateway('doctor.memory.resetDreamDiary'),
      resetGroundedShortTerm: () => callGateway('doctor.memory.resetGroundedShortTerm'),
      repairDreamingArtifacts: () => callGateway('doctor.memory.repairDreamingArtifacts'),
      dedupeDreamDiary: () => callGateway('doctor.memory.dedupeDreamDiary'),
      backfillDreamDiary: () => callGateway('doctor.memory.backfillDreamDiary'),
    },
  },

  // ========================================
  // Phase 1: 设备管理 (Device)
  // ========================================
  device: {
    pair: {
      list: () => callGateway('device.pair.list'),
      approve: (requestId: string) =>
        callGateway('device.pair.approve', { requestId }),
      reject: (requestId: string) =>
        callGateway('device.pair.reject', { requestId }),
      remove: (deviceId: string) =>
        callGateway('device.pair.remove', { deviceId }),
    },
    token: {
      rotate: (deviceId: string) =>
        callGateway('device.token.rotate', { deviceId }),
      revoke: (deviceId: string) =>
        callGateway('device.token.revoke', { deviceId }),
    },
  },

  // ========================================
  // Phase 1: 工具箱 (Tools)
  // ========================================
  tools: {
    catalog: (agentId?: string) =>
      callGateway('tools.catalog', { agentId }),
    effective: (sessionKey: string) =>
      callGateway('tools.effective', { sessionKey }),
    invoke: (toolName: string, args: unknown, sessionKey?: string) =>
      callGateway('tools.invoke', { toolName, args, sessionKey }),
  },
  commands: {
    list: (agentId?: string) =>
      callGateway('commands.list', { agentId }),
  },

  // ========================================
  // Phase 1: 环境/节点 (Environments & Nodes)
  // ========================================
  environments: {
    list: () => callGateway('environments.list'),
    status: () => callGateway('environments.status'),
  },
  node: {
    list: () => callGateway('node.list'),
    describe: (nodeId: string) =>
      callGateway('node.describe', { nodeId }),
    rename: (nodeId: string, name: string) =>
      callGateway('node.rename', { nodeId, displayName: name }),
    pair: {
      list: () => callGateway('node.pair.list'),
      approve: (requestId: string) =>
        callGateway('node.pair.approve', { requestId }),
      reject: (requestId: string) =>
        callGateway('node.pair.reject', { requestId }),
      remove: (nodeId: string) =>
        callGateway('node.pair.remove', { nodeId }),
    },
    invoke: (nodeId: string, command: string, args?: unknown) =>
      callGateway('node.invoke', { nodeId, command, args }),
  },

  // ========================================
  // Phase 1: 工件管理 (Artifacts)
  // ========================================
  artifacts: {
    list: (sessionKey: string) =>
      callGateway('artifacts.list', { sessionKey }),
    get: (artifactId: string) =>
      callGateway('artifacts.get', { artifactId }),
    download: (artifactId: string) =>
      callGateway('artifacts.download', { artifactId }),
  },

  // ========================================
  // Phase 2: 语音/TTS
  // ========================================
  tts: {
    status: () => callGateway('tts.status'),
    providers: () => callGateway('tts.providers'),
    personas: () => callGateway('tts.personas'),
    enable: () => callGateway('tts.enable'),
    disable: () => callGateway('tts.disable'),
    setProvider: (provider: string) =>
      callGateway('tts.setProvider', { provider }),
    setPersona: (persona: string) =>
      callGateway('tts.setPersona', { persona }),
    convert: (text: string, options?: Record<string, unknown>) =>
      callGateway('tts.convert', { text, ...options }),
  },
  talk: {
    catalog: () => callGateway('talk.catalog'),
    config: () => callGateway('talk.config'),
    mode: (mode?: string) =>
      callGateway('talk.mode', mode !== undefined ? { mode } : {}),
    speak: (text: string) =>
      callGateway('talk.speak', { text }),
  },
  voicewake: {
    get: () => callGateway('voicewake.get'),
    set: (config: unknown) =>
      callGateway('voicewake.set', config as Record<string, unknown>),
    routing: {
      get: () => callGateway('voicewake.routing.get'),
      set: (rules: unknown) =>
        callGateway('voicewake.routing.set', { config: rules }),
    },
  },

  // ========================================
  // Phase 2: 执行审批 & 插件审批
  // ========================================
  execApproval: {
    get: (approvalId: string) =>
      callGateway('exec.approval.get', { id: approvalId }),
    list: () => callGateway('exec.approval.list'),
    resolve: (approvalId: string, approved: boolean, reason?: string) =>
      callGateway('exec.approval.resolve', { id: approvalId, decision: approved ? 'allow-once' : 'deny' }),
  },
  execApprovals: {
    get: () => callGateway('exec.approvals.get'),
    set: (config: unknown) =>
      setExecApprovals(config),
    nodeGet: (nodeId: string) =>
      callGateway('exec.approvals.node.get', { nodeId }),
    nodeSet: (nodeId: string, config: unknown) =>
      callGateway('exec.approvals.node.set', { nodeId, config }),
  },
  pluginApproval: {
    list: () => callGateway('plugin.approval.list'),
    resolve: (approvalId: string, approved: boolean) =>
      callGateway('plugin.approval.resolve', { id: approvalId, decision: approved ? 'allow-once' : 'deny' }),
  },

  // ========================================
  // Phase 2: 密钥管理
  // ========================================
  secrets: {
    reload: () => callGateway('secrets.reload'),
    list: () =>
      unsupportedGatewayMethod('secrets.list'),
    resolve: (commandName: string, targetIds: string[]) =>
      callGateway('secrets.resolve', { commandName, targetIds }),
  },

  // ========================================
  // Phase 3: 更新 & 系统
  // ========================================
  update: {
    status: () => callGateway('update.status'),
    run: () => callGateway('update.run'),
  },
  gateway: {
    identity: {
      get: () => callGateway('gateway.identity.get'),
    },
    restart: {
      request: (reason?: string) =>
        callGateway('gateway.restart.request', { reason }),
      preflight: () => callGateway('gateway.restart.preflight'),
    },
  },
  system: {
    presence: () => callGateway('system-presence'),
    event: (event: string, data: unknown) =>
      callGateway('system-event', { event, data }),
  },
  diagnostics: {
    stability: () => callGateway('diagnostics.stability'),
  },
  status: () => callGateway('status'),
  wizard: {
    start: () => callGateway('wizard.start'),
    status: () => callGateway('wizard.status'),
    cancel: () => callGateway('wizard.cancel'),
  },
  push: {
    vapidPublicKey: () => unsupportedGatewayMethod('push.web.vapidPublicKey'),
    subscribe: (subscription: unknown) =>
      unsupportedGatewayMethod('push.web.subscribe'),
    unsubscribe: () => unsupportedGatewayMethod('push.web.unsubscribe'),
  },
}

function normalizeSessionsList(raw: unknown): Array<Record<string, unknown>> {
  const sessions = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { sessions?: unknown })?.sessions)
      ? (raw as { sessions: unknown[] }).sessions
      : []

  return sessions.map((session) => normalizeSession(session))
}

function normalizeSession(raw: unknown): Record<string, unknown> {
  const session = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const entry = session.entry && typeof session.entry === 'object'
    ? session.entry as Record<string, unknown>
    : {}
  const key = readString(session.key) || readString(session.sessionKey) || readString(entry.key)
  const createdAt = readTime(session.createdAt) || readTime(entry.createdAt) || Date.now()
  const lastMessageAt = readTime(session.lastMessageAt) || readTime(entry.lastMessageAt)

  return {
    ...session,
    key,
    agentId: readString(session.agentId) || readString(entry.agentId),
    createdAt,
    lastMessageAt,
    title: readString(session.displayName) || readString(session.label) || readString(entry.label)
  }
}

function normalizeMessages(raw: unknown): Array<Record<string, unknown>> {
  const messages = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { messages?: unknown })?.messages)
      ? (raw as { messages: unknown[] }).messages
      : []

  return messages.map((message, index) => {
    const msg = message && typeof message === 'object' ? message as Record<string, unknown> : {}
    const role = readString(msg.role) || readString(msg.author) || 'assistant'
    const content = readString(msg.content) || readString(msg.text) || readString(msg.message) || ''
    return {
      ...msg,
      id: readString(msg.id) || `${role}-${readTime(msg.createdAt) || Date.now()}-${index}`,
      role,
      content,
      createdAt: readTime(msg.createdAt) || readTime(msg.ts) || Date.now()
    }
  })
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function readTime(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

export default gatewayApi
