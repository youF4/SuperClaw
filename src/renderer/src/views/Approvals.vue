<script setup lang="ts">
import { ref, onMounted } from 'vue'
import gatewayApi from '@/lib/gateway'
import { useGatewayStore } from '@/stores/gateway'
import { notify } from '@/composables/useNotification'

const gatewayStore = useGatewayStore()

interface ExecApproval {
  id: string
  command: string
  targetId: string
  requestedAt: number
  status: 'pending' | 'approved' | 'rejected'
  requestedBy?: string
}

interface PluginApproval {
  id: string
  pluginId: string
  pluginName: string
  requestedAt: number
  status: 'pending' | 'approved' | 'rejected'
}

interface ExecApprovalsConfig {
  path?: string
  exists: boolean
  hash?: string
  ask: 'off' | 'on-miss' | 'always'
  security?: string
  file: Record<string, unknown>
}

const activeTab = ref<'exec' | 'plugin' | 'config'>('exec')
const execApprovals = ref<ExecApproval[]>([])
const pluginApprovals = ref<PluginApproval[]>([])
const execConfig = ref<ExecApprovalsConfig | null>(null)
const loading = ref(false)

onMounted(async () => {
  await gatewayStore.checkStatus()
  if (gatewayStore.running) await loadAll()
})

async function loadAll() {
  loading.value = true
  await Promise.all([loadExecApprovals(), loadPluginApprovals(), loadExecConfig()])
  loading.value = false
}

async function loadExecApprovals() {
  const res = await gatewayApi.execApproval.list()
  if (res.ok && res.result) execApprovals.value = normalizeExecApprovals(res.result)
}

async function loadPluginApprovals() {
  const res = await gatewayApi.pluginApproval.list()
  if (res.ok && res.result) pluginApprovals.value = normalizePluginApprovals(res.result)
}

async function loadExecConfig() {
  const res = await gatewayApi.execApprovals.get()
  if (res.ok && res.result) execConfig.value = normalizeExecConfig(res.result)
}

async function resolveExec(id: string, approved: boolean) {
  const res = await gatewayApi.execApproval.resolve(id, approved)
  if (res.ok) {
    notify(`执行${approved ? '已批准' : '已拒绝'}`, approved ? 'success' : 'info')
    await loadExecApprovals()
  } else notify(`操作失败: ${res.error}`, 'error')
}

async function resolvePlugin(id: string, approved: boolean) {
  const res = await gatewayApi.pluginApproval.resolve(id, approved)
  if (res.ok) {
    notify(`插件${approved ? '已批准' : '已拒绝'}`, approved ? 'success' : 'info')
    await loadPluginApprovals()
  } else notify(`操作失败: ${res.error}`, 'error')
}

async function saveExecConfig() {
  if (!execConfig.value) return
  const defaults = isRecord(execConfig.value.file.defaults) ? execConfig.value.file.defaults : {}
  const file = {
    ...execConfig.value.file,
    defaults: {
      ...defaults,
      ask: execConfig.value.ask
    }
  }
  const res = await gatewayApi.execApprovals.set({ file })
  if (res.ok) {
    notify('执行审批配置已保存', 'success')
    await loadExecConfig()
  } else notify(`保存失败: ${res.error}`, 'error')
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN')
}

function normalizeExecApprovals(raw: unknown): ExecApproval[] {
  return readList(raw).map((item, index) => {
    const record = isRecord(item) ? item : {}
    const request = isRecord(record.request) ? record.request : record
    const id = readString(record.id) || readString(record.runId) || `exec-${index}`
    const decision = readString(record.decision)
    const resolvedAt = readTime(record.resolvedAtMs) || readTime(record.resolvedAt)
    return {
      id,
      command: readCommand(request),
      targetId: readString(request.nodeId) || readString(request.host) || readString(record.targetId) || '-',
      requestedAt: readTime(record.createdAtMs) || readTime(record.requestedAt) || readTime(record.ts) || Date.now(),
      status: resolvedAt || decision ? (decision === 'deny' ? 'rejected' : 'approved') : 'pending',
      requestedBy: readString(record.requestedByClientId) || readString(record.requestedByDeviceId)
    }
  })
}

function normalizePluginApprovals(raw: unknown): PluginApproval[] {
  return readList(raw).map((item, index) => {
    const record = isRecord(item) ? item : {}
    const request = isRecord(record.request) ? record.request : record
    const id = readString(record.id) || `plugin-${index}`
    const decision = readString(record.decision)
    const resolvedAt = readTime(record.resolvedAtMs) || readTime(record.resolvedAt)
    const pluginId = readString(request.pluginId) || readString(record.pluginId) || 'plugin'
    return {
      id,
      pluginId,
      pluginName: readString(request.title) || readString(record.pluginName) || pluginId,
      requestedAt: readTime(record.createdAtMs) || readTime(record.requestedAt) || readTime(record.ts) || Date.now(),
      status: resolvedAt || decision ? (decision === 'deny' ? 'rejected' : 'approved') : 'pending'
    }
  })
}

function normalizeExecConfig(raw: unknown): ExecApprovalsConfig {
  const data = isRecord(raw) ? raw : {}
  const file = isRecord(data.file) ? data.file : {}
  const defaults = isRecord(file.defaults) ? file.defaults : {}
  const ask = readString(defaults.ask)
  return {
    path: readString(data.path),
    exists: data.exists === true,
    hash: readString(data.hash),
    ask: ask === 'off' || ask === 'always' ? ask : 'on-miss',
    security: readString(defaults.security),
    file
  }
}

function readList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const data = isRecord(raw) ? raw : {}
  for (const key of ['items', 'approvals', 'records', 'requests', 'pending']) {
    const value = data[key]
    if (Array.isArray(value)) return value
  }
  return []
}

function readCommand(request: Record<string, unknown>): string {
  const raw = readString(request.rawCommand) || readString(request.command)
  if (raw) return raw
  if (Array.isArray(request.command)) return request.command.filter((entry): entry is string => typeof entry === 'string').join(' ')
  const plan = isRecord(request.systemRunPlan) ? request.systemRunPlan : {}
  if (Array.isArray(plan.argv)) return plan.argv.filter((entry): entry is string => typeof entry === 'string').join(' ')
  return 'system.run'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readTime(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function askLabel(ask: string): string {
  return { off: '不主动询问', 'on-miss': '未命中时询问', always: '总是询问' }[ask] || ask
}
</script>

<template>
  <div class="approvals-page">
    <div class="page-header">
      <h2>审批中心</h2>
      <p>管理执行审批和插件审批请求</p>
    </div>

    <div v-if="!gatewayStore.running" class="gateway-warning">
      <p>Gateway 未运行</p>
      <button @click="gatewayStore.start()">启动 Gateway</button>
    </div>

    <template v-if="gatewayStore.running">
      <div class="tabs">
        <button :class="{ active: activeTab === 'exec' }" @click="activeTab = 'exec'">执行审批</button>
        <button :class="{ active: activeTab === 'plugin' }" @click="activeTab = 'plugin'">插件审批</button>
        <button :class="{ active: activeTab === 'config' }" @click="activeTab = 'config'">审批策略</button>
      </div>

      <!-- 执行审批 -->
      <div v-if="activeTab === 'exec'" class="tab-content">
        <div class="actions-bar">
          <button @click="loadExecApprovals" class="refresh-btn">刷新</button>
        </div>
        <div v-if="loading" class="loading">加载中...</div>
        <div v-else-if="execApprovals.length === 0" class="empty"><p>暂无待处理的执行审批</p></div>
        <div v-else class="approval-list">
          <div v-for="item in execApprovals" :key="item.id" class="approval-item">
            <div class="approval-info">
              <div class="approval-header">
                <code class="approval-command">{{ item.command }}</code>
                <span class="status-badge" :class="item.status">
                  {{ item.status === 'pending' ? '待审批' : item.status === 'approved' ? '已批准' : '已拒绝' }}
                </span>
              </div>
              <div class="approval-meta">
                <span>目标：{{ item.targetId }}</span>
                <span>请求时间：{{ formatTime(item.requestedAt) }}</span>
                <span v-if="item.requestedBy">请求者：{{ item.requestedBy }}</span>
              </div>
            </div>
            <div v-if="item.status === 'pending'" class="approval-actions">
              <button @click="resolveExec(item.id, true)" class="btn-approve">批准</button>
              <button @click="resolveExec(item.id, false)" class="btn-reject">拒绝</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 插件审批 -->
      <div v-if="activeTab === 'plugin'" class="tab-content">
        <div class="actions-bar">
          <button @click="loadPluginApprovals" class="refresh-btn">刷新</button>
        </div>
        <div v-if="loading" class="loading">加载中...</div>
        <div v-else-if="pluginApprovals.length === 0" class="empty"><p>暂无待处理的插件审批</p></div>
        <div v-else class="approval-list">
          <div v-for="item in pluginApprovals" :key="item.id" class="approval-item">
            <div class="approval-info">
              <div class="approval-header">
                <span class="plugin-name">{{ item.pluginName || item.pluginId }}</span>
                <span class="status-badge" :class="item.status">
                  {{ item.status === 'pending' ? '待审批' : item.status === 'approved' ? '已批准' : '已拒绝' }}
                </span>
              </div>
              <div class="approval-meta">
                <span>插件 ID：{{ item.pluginId }}</span>
                <span>请求时间：{{ formatTime(item.requestedAt) }}</span>
              </div>
            </div>
            <div v-if="item.status === 'pending'" class="approval-actions">
              <button @click="resolvePlugin(item.id, true)" class="btn-approve">批准</button>
              <button @click="resolvePlugin(item.id, false)" class="btn-reject">拒绝</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 审批策略配置 -->
      <div v-if="activeTab === 'config'" class="tab-content">
        <div v-if="loading" class="loading">加载中...</div>
        <div v-else-if="execConfig" class="config-panel">
          <div class="config-row">
            <span class="label">配置文件</span>
            <span class="value">{{ execConfig.path || '-' }}</span>
          </div>
          <div class="config-row">
            <span class="label">默认询问</span>
            <span class="badge" :class="execConfig.ask">
              {{ askLabel(execConfig.ask) }}
            </span>
          </div>
          <div class="config-row">
            <span class="label">安全模式</span>
            <span class="value">{{ execConfig.security || '继承默认' }}</span>
          </div>
          <div class="config-row">
            <label>默认询问策略</label>
            <select v-model="execConfig.ask" class="config-select">
              <option value="off">不主动询问</option>
              <option value="on-miss">未命中时询问</option>
              <option value="always">总是询问</option>
            </select>
          </div>
          <button @click="saveExecConfig" class="save-btn">保存配置</button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.approvals-page { padding: 24px; max-width: 1200px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { margin: 0 0 8px; font-size: 24px; color: #fff; }
.page-header p { margin: 0; color: #888; }

.gateway-warning {
  background: #2a2a4e; padding: 16px; border-radius: 8px; margin-bottom: 24px;
  display: flex; align-items: center; gap: 16px;
}
.gateway-warning p { color: #fbbf24; margin: 0; }
.gateway-warning button { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; }

.tabs { display: flex; gap: 8px; margin-bottom: 24px; }
.tabs button {
  padding: 10px 20px; background: #1a1a2e; border: 1px solid #2a2a4e;
  border-radius: 8px; color: #a0a0c0; cursor: pointer; font-size: 14px;
}
.tabs button.active { background: #4a4a8e; color: #fff; border-color: #4a4a8e; }

.actions-bar { margin-bottom: 16px; }
.refresh-btn { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; font-size: 13px; }

.loading, .empty { text-align: center; padding: 60px 20px; color: #888; }

.approval-list { display: flex; flex-direction: column; gap: 8px; }
.approval-item {
  background: #1a1a2e; padding: 16px; border-radius: 10px; border: 1px solid #2a2a4e;
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
}
.approval-info { flex: 1; }
.approval-header { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.approval-command { font-size: 14px; color: #60a5fa; background: #0f0f1a; padding: 4px 8px; border-radius: 4px; word-break: break-all; }
.plugin-name { font-size: 15px; color: #fff; font-weight: 500; }

.status-badge { padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 500; }
.status-badge.pending { background: rgba(251, 191, 36, 0.2); color: #fbbf24; }
.status-badge.approved { background: rgba(34, 197, 94, 0.2); color: #22c55e; }
.status-badge.rejected { background: rgba(239, 68, 68, 0.2); color: #ef4444; }

.approval-meta { display: flex; gap: 16px; font-size: 12px; color: #666; flex-wrap: wrap; }

.approval-actions { display: flex; gap: 8px; flex-shrink: 0; }
.approval-actions button { padding: 8px 16px; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; }
.btn-approve { background: #22c55e; color: #fff; }
.btn-reject { background: #ef4444; color: #fff; }

.config-panel {
  background: #1a1a2e; padding: 24px; border-radius: 12px; border: 1px solid #2a2a4e;
}
.config-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid #2a2a4e; }
.config-row:last-child { border-bottom: none; }
.config-row .label { color: #888; font-size: 14px; min-width: 100px; }
.config-row .value { color: #e0e0e0; }
.badge.off { background: rgba(107, 114, 128, 0.2); color: #9ca3af; padding: 4px 10px; border-radius: 12px; font-size: 12px; }
.badge.on-miss { background: rgba(251, 191, 36, 0.2); color: #fbbf24; padding: 4px 10px; border-radius: 12px; font-size: 12px; }
.badge.always { background: rgba(239, 68, 68, 0.2); color: #ef4444; padding: 4px 10px; border-radius: 12px; font-size: 12px; }

.config-select {
  padding: 8px 10px; background: #0f0f1a; border: 1px solid #2a2a4e;
  border-radius: 6px; color: #fff; font-size: 14px;
}

.save-btn { margin-top: 20px; padding: 12px 24px; background: #4a4a8e; border: none; border-radius: 8px; color: #fff; cursor: pointer; font-size: 14px; }
</style>
