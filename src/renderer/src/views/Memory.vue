<script setup lang="ts">
import { ref, onMounted } from 'vue'
import gatewayApi from '@/lib/gateway'
import { useGatewayStore } from '@/stores/gateway'
import { notify } from '@/composables/useNotification'

const gatewayStore = useGatewayStore()

interface MemoryStatus {
  agentId?: string
  provider?: string
  dreaming: boolean
  shortTermCount: number
  groundedCount: number
  diaryEntryCount: number
  health: 'good' | 'warning' | 'error'
  embeddingError?: string
}

interface DiaryEntry {
  id: string
  timestamp: number
  summary: string
  type: string
  details?: string
}

const memoryStatus = ref<MemoryStatus | null>(null)
const diaryEntries = ref<DiaryEntry[]>([])
const loading = ref(false)
const diaryLoading = ref(false)
const actionRunning = ref(false)
const showDetails = ref(false)

onMounted(async () => {
  await gatewayStore.checkStatus()
  if (gatewayStore.running) {
    await loadData()
  }
})

async function loadData() {
  await Promise.all([loadMemoryStatus(), loadDiary()])
}

async function loadMemoryStatus() {
  loading.value = true
  try {
    const res = await gatewayApi.doctor.memory.status()
    if (res.ok && res.result) {
      memoryStatus.value = normalizeMemoryStatus(res.result)
    } else {
      notify(`获取记忆状态失败: ${res.error || '未知错误'}`, 'error')
    }
  } catch (error) {
    notify(`获取记忆状态失败: ${error instanceof Error ? error.message : '未知错误'}`, 'error')
  } finally {
    loading.value = false
  }
}

async function loadDiary() {
  diaryLoading.value = true
  try {
    const res = await gatewayApi.doctor.memory.dreamDiary()
    if (res.ok && res.result) {
      diaryEntries.value = normalizeDiaryEntries(res.result)
      if (memoryStatus.value) {
        memoryStatus.value.diaryEntryCount = diaryEntries.value.length
      }
    } else {
      notify(`获取梦境日记失败: ${res.error || '未知错误'}`, 'error')
    }
  } catch (error) {
    notify(`获取梦境日记失败: ${error instanceof Error ? error.message : '未知错误'}`, 'error')
  } finally {
    diaryLoading.value = false
  }
}

async function runAction(name: string, fn: () => Promise<unknown>) {
  actionRunning.value = true
  try {
    const res = await fn() as { ok: boolean; error?: string }
    if (res.ok) {
      notify(`${name} 成功`, 'success')
      await loadData()
    } else {
      notify(`${name} 失败: ${res.error || '未知错误'}`, 'error')
    }
  } catch (error) {
    notify(`${name} 失败: ${error instanceof Error ? error.message : '未知错误'}`, 'error')
  } finally {
    actionRunning.value = false
  }
}

function confirmAndRun(name: string, fn: () => Promise<unknown>) {
  if (confirm(`确定要${name}吗？此操作不可撤销。`)) {
    runAction(name, fn)
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN')
}

function healthLabel(s: string): string {
  return { good: '良好', warning: '警告', error: '异常' }[s] || s
}

function normalizeMemoryStatus(raw: unknown): MemoryStatus {
  const data = isRecord(raw) ? raw : {}
  const embedding = isRecord(data.embedding) ? data.embedding : {}
  const dreaming = isRecord(data.dreaming) ? data.dreaming : {}
  const embeddingOk = embedding.ok === true
  const embeddingChecked = embedding.checked !== false
  const health: MemoryStatus['health'] = embeddingOk ? 'good' : embeddingChecked ? 'error' : 'warning'

  return {
    agentId: readString(data.agentId),
    provider: readString(data.provider),
    dreaming: dreaming.enabled === true,
    shortTermCount: readNumber(dreaming.shortTermCount) || 0,
    groundedCount: readNumber(dreaming.groundedSignalCount) || readNumber(dreaming.promotedTotal) || 0,
    diaryEntryCount: diaryEntries.value.length,
    health,
    embeddingError: readString(embedding.error)
  }
}

function normalizeDiaryEntries(raw: unknown): DiaryEntry[] {
  if (Array.isArray(raw)) {
    return raw.map((entry, index) => normalizeDiaryEntry(entry, index)).filter((entry): entry is DiaryEntry => Boolean(entry))
  }

  const data = isRecord(raw) ? raw : {}
  if (Array.isArray(data.entries)) {
    return data.entries.map((entry, index) => normalizeDiaryEntry(entry, index)).filter((entry): entry is DiaryEntry => Boolean(entry))
  }

  const content = readString(data.content)
  if (!content) return []
  return parseDiaryContent(content, readTime(data.updatedAtMs), readString(data.path))
}

function normalizeDiaryEntry(raw: unknown, index: number): DiaryEntry | null {
  const entry = isRecord(raw) ? raw : {}
  const summary = readString(entry.summary) || readString(entry.title) || readString(entry.content) || readString(entry.body)
  if (!summary) return null

  return {
    id: readString(entry.id) || `entry-${index}`,
    timestamp: readTime(entry.timestamp) || readTime(entry.ts) || readTime(entry.updatedAtMs) || Date.now(),
    summary,
    type: readString(entry.type) || '日记',
    details: readString(entry.details) || readString(entry.content) || readString(entry.body)
  }
}

function parseDiaryContent(content: string, updatedAtMs?: number, path?: string): DiaryEntry[] {
  const sections = content
    .split(/\n(?=#{1,3}\s+)/)
    .map(section => section.trim())
    .filter(Boolean)
  const chunks = sections.length > 0 ? sections : [content.trim()]

  return chunks.map((chunk, index) => {
    const lines = chunk.split('\n').map(line => line.trim()).filter(Boolean)
    const heading = lines[0]?.match(/^#{1,3}\s+(.+)$/)
    const title = heading?.[1] || lines[0] || path || '梦境日记'
    const dateText = title.match(/\d{4}-\d{2}-\d{2}/)?.[0]
    const timestamp = dateText ? Date.parse(dateText) : updatedAtMs || Date.now()
    const details = heading ? lines.slice(1).join('\n') : lines.slice(1).join('\n') || chunk

    return {
      id: `${path || 'dream-diary'}-${index}`,
      timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
      summary: title,
      type: path || 'DREAMS.md',
      details
    }
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function readTime(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}
</script>

<template>
  <div class="memory-page">
    <div class="page-header">
      <h2>记忆管理</h2>
      <p>查看和管理 Agent 记忆系统、梦境日志</p>
    </div>

    <div v-if="!gatewayStore.running" class="gateway-warning">
      <p>Gateway 未运行，无法获取记忆状态</p>
      <button @click="gatewayStore.start()">启动 Gateway</button>
    </div>

    <template v-if="gatewayStore.running">
      <!-- 记忆状态 -->
      <section class="section">
        <h3>记忆系统状态</h3>
        <div v-if="loading" class="loading">加载中...</div>
        <div v-else-if="memoryStatus" class="status-grid">
          <div class="stat-card">
            <div class="stat-value" :class="memoryStatus.health">{{ healthLabel(memoryStatus.health) }}</div>
            <div class="stat-label">系统健康</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">{{ memoryStatus.dreaming ? '已启用' : '已禁用' }}</div>
            <div class="stat-label">梦境状态</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">{{ memoryStatus.shortTermCount }}</div>
            <div class="stat-label">短时记忆</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">{{ memoryStatus.groundedCount }}</div>
            <div class="stat-label">固化记忆</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">{{ memoryStatus.diaryEntryCount }}</div>
            <div class="stat-label">梦境条目</div>
          </div>
        </div>
        <p v-if="memoryStatus?.embeddingError" class="status-note">
          {{ memoryStatus.embeddingError }}
        </p>
      </section>

      <!-- 操作面板 -->
      <section class="section">
        <h3>维护操作</h3>
        <div class="actions-panel">
          <button @click="runAction('修复梦境工件', () => gatewayApi.doctor.memory.repairDreamingArtifacts())" :disabled="actionRunning" class="action-btn">
            修复梦境工件
          </button>
          <button @click="runAction('重置短时记忆', () => gatewayApi.doctor.memory.resetGroundedShortTerm())" :disabled="actionRunning" class="action-btn">
            重置短时记忆
          </button>
          <button @click="runAction('梦境日记去重', () => gatewayApi.doctor.memory.dedupeDreamDiary())" :disabled="actionRunning" class="action-btn">
            梦境日记去重
          </button>
          <button @click="runAction('回填梦境日记', () => gatewayApi.doctor.memory.backfillDreamDiary())" :disabled="actionRunning" class="action-btn">
            回填梦境日记
          </button>
          <button @click="confirmAndRun('重置梦境日记', () => gatewayApi.doctor.memory.resetDreamDiary())" :disabled="actionRunning" class="action-btn danger">
            重置梦境日记
          </button>
        </div>
      </section>

      <!-- 梦境日志 -->
      <section class="section">
        <div class="section-header">
          <h3>梦境日记</h3>
          <label class="toggle-label">
            <input type="checkbox" v-model="showDetails" />
            显示详情
          </label>
        </div>
        <div v-if="diaryLoading" class="loading">加载中...</div>
        <div v-else-if="diaryEntries.length === 0" class="empty">
          <p>暂无梦境日记条目</p>
        </div>
        <div v-else class="diary-list">
          <div v-for="entry in diaryEntries" :key="entry.id" class="diary-item">
            <div class="diary-header">
              <span class="diary-type">{{ entry.type }}</span>
              <span class="diary-time">{{ formatTime(entry.timestamp) }}</span>
            </div>
            <p class="diary-summary">{{ entry.summary }}</p>
            <p v-if="showDetails && entry.details" class="diary-details">{{ entry.details }}</p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.memory-page {
  padding: 24px;
  max-width: 1200px;
}
.page-header { margin-bottom: 24px; }
.page-header h2 { margin: 0 0 8px; font-size: 24px; color: #fff; }
.page-header p { margin: 0; color: #888; }

.gateway-warning {
  background: #2a2a4e; padding: 16px; border-radius: 8px; margin-bottom: 24px;
  display: flex; align-items: center; gap: 16px;
}
.gateway-warning p { color: #fbbf24; margin: 0; }
.gateway-warning button {
  padding: 8px 16px; background: #4a4a8e; border: none;
  border-radius: 6px; color: #fff; cursor: pointer;
}

.section { margin-bottom: 32px; }
.section h3 { margin: 0 0 16px; font-size: 18px; color: #fff; }
.section-header { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
.section-header h3 { margin: 0; }

.loading, .empty { text-align: center; padding: 60px 20px; color: #888; }

.status-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 16px;
}
.stat-card {
  background: #1a1a2e; padding: 24px; border-radius: 12px; text-align: center;
  border: 1px solid #2a2a4e;
}
.stat-value { font-size: 24px; font-weight: 600; color: #fff; margin-bottom: 8px; }
.stat-value.good { color: #22c55e; }
.stat-value.warning { color: #fbbf24; }
.stat-value.error { color: #ef4444; }
.stat-label { font-size: 14px; color: #888; }
.status-note { margin: 12px 0 0; color: #fbbf24; font-size: 13px; }

.actions-panel {
  display: flex; flex-wrap: wrap; gap: 12px;
  background: #1a1a2e; padding: 20px; border-radius: 12px; border: 1px solid #2a2a4e;
}
.action-btn {
  padding: 10px 20px; border: none; border-radius: 8px; cursor: pointer;
  font-size: 14px; background: #4a4a8e; color: #fff;
}
.action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.action-btn:hover:not(:disabled) { background: #5a5aae; }
.action-btn.danger { background: #7f1d1d; color: #fca5a5; }
.action-btn.danger:hover:not(:disabled) { background: #991b1b; }

.diary-list { display: flex; flex-direction: column; gap: 8px; }
.diary-item {
  background: #1a1a2e; padding: 16px; border-radius: 8px; border: 1px solid #2a2a4e;
}
.diary-header { display: flex; justify-content: space-between; margin-bottom: 8px; }
.diary-type {
  font-size: 12px; padding: 2px 8px; border-radius: 4px;
  background: #4a4a8e; color: #fff;
}
.diary-time { font-size: 12px; color: #666; }
.diary-summary { color: #e0e0e0; font-size: 14px; margin: 0; line-height: 1.5; }
.diary-details {
  color: #888; font-size: 13px; margin: 8px 0 0; padding-top: 8px;
  border-top: 1px solid #2a2a4e; line-height: 1.5; white-space: pre-wrap;
}

.toggle-label {
  font-size: 13px; color: #888; display: flex; align-items: center; gap: 6px; cursor: pointer;
}
</style>
