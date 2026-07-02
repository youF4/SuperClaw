<script setup lang="ts">
import { ref, watch } from 'vue'
import gatewayApi, { type GatewayResponse } from '@/lib/gateway'
import { notify } from '@/composables/useNotification'
import { useGatewayData, useGatewayPage } from '@/composables/useGatewayData'
import { formatSize } from '@/lib/utils'

interface Session {
  key: string
  name?: string
  title?: string
  createdAt: number
}

interface Artifact {
  id: string
  name: string
  type: 'image' | 'code' | 'text' | 'file'
  size: number
  createdAt: number
  mimeType?: string
  sessionKey?: string
}

interface ArtifactDetail {
  id: string
  name: string
  type: string
  size: number
  mimeType: string
  createdAt: number
  sessionKey: string
  downloadUrl?: string
  data?: string
}

const { gatewayStore } = useGatewayPage()
const selectedSession = ref<string | null>(null)
const { data: sessions } = useGatewayData<Session[]>(
  () => gatewayApi.sessions.list() as Promise<GatewayResponse<Session[]>>,
  { immediate: true }
)
const artifacts = ref<Artifact[]>([])
const selectedArtifact = ref<ArtifactDetail | null>(null)
const loading = ref(false)
const detailLoading = ref(false)

async function loadArtifacts() {
  if (!selectedSession.value) return
  loading.value = true
  try {
    const res = await gatewayApi.artifacts.list(selectedSession.value)
    if (res.ok && res.result) {
      artifacts.value = normalizeArtifacts(res.result)
    } else {
      notify(`获取工件列表失败: ${res.error || '未知错误'}`, 'error')
    }
  } finally {
    loading.value = false
  }
}

async function selectArtifact(artifactId: string) {
  detailLoading.value = true
  selectedArtifact.value = null
  try {
    const res = await gatewayApi.artifacts.get(artifactId)
    if (res.ok && res.result) {
      selectedArtifact.value = normalizeArtifactDetail(res.result)
    } else {
      notify(`获取工件详情失败: ${res.error || '未知错误'}`, 'error')
    }
  } finally {
    detailLoading.value = false
  }
}

/** 校验 URL 是否安全，防止 XSS */
const ALLOWED_PROTOCOLS = ['https:', 'http:', 'data:', 'blob:'] as const
function isSafeUrl(url: string): boolean {
  try { return ALLOWED_PROTOCOLS.includes(new URL(url).protocol as typeof ALLOWED_PROTOCOLS[number]) }
  catch { return false }
}

async function downloadArtifact(artifactId: string) {
  const res = await gatewayApi.artifacts.download(artifactId)
  if (!res.ok || !res.result) {
    notify(`下载失败: ${res.error || '未知错误'}`, 'error')
    return
  }
  const data = res.result as { artifact?: unknown; data?: string; url?: string; filename?: string; encoding?: string }
  const artifact = normalizeArtifactDetail(data.artifact || {})
  const filename = data.filename || artifact.name || `artifact-${artifactId}`
  if (data.url && isSafeUrl(data.url)) {
    window.open(data.url, '_blank', 'noopener,noreferrer')
  } else if (data.data && data.encoding === 'base64') {
    downloadBase64(data.data, artifact.mimeType || 'application/octet-stream', filename)
  } else if (data.data && isSafeUrl(data.data)) {
    const link = document.createElement('a')
    link.rel = 'noopener noreferrer'
    link.href = data.data
    link.download = filename
    link.click()
  } else {
    notify('下载地址不合法，已阻止', 'error')
    return
  }
  notify('工件下载已触发', 'success')
}

watch(selectedSession, () => {
  artifacts.value = []
  selectedArtifact.value = null
  if (selectedSession.value) loadArtifacts()
})

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN')
}

function typeIcon(type: string): string {
  return { image: '🖼️', code: '📄', text: '📝', file: '📎' }[type] || '📎'
}

function typeLabel(type: string): string {
  return { image: '图片', code: '代码', text: '文本', file: '文件' }[type] || type
}

function normalizeArtifacts(raw: unknown): Artifact[] {
  const data = isRecord(raw) ? raw : {}
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(data.artifacts)
      ? data.artifacts
      : []
  return list.map((item, index) => normalizeArtifact(item, index)).filter((item): item is Artifact => Boolean(item))
}

function normalizeArtifactDetail(raw: unknown): ArtifactDetail {
  const data = isRecord(raw) && isRecord(raw.artifact) ? raw.artifact : raw
  const artifact = normalizeArtifact(data, 0)
  const record = isRecord(data) ? data : {}
  return {
    id: artifact?.id || readString(record.artifactId) || 'unknown',
    name: artifact?.name || '未命名工件',
    type: artifact?.type || 'file',
    size: artifact?.size || 0,
    mimeType: readString(record.mimeType) || artifact?.mimeType || 'application/octet-stream',
    createdAt: artifact?.createdAt || Date.now(),
    sessionKey: readString(record.sessionKey) || '',
    downloadUrl: readString(record.downloadUrl) || readString(record.url),
    data: readString(record.data)
  }
}

function normalizeArtifact(raw: unknown, index: number): Artifact | null {
  const item = isRecord(raw) ? raw : {}
  const id = readString(item.id) || readString(item.artifactId)
  if (!id) return null
  const mimeType = readString(item.mimeType)
  return {
    id,
    name: readString(item.name) || readString(item.filename) || `artifact-${index + 1}`,
    type: normalizeArtifactType(readString(item.type), mimeType),
    size: readNumber(item.size) || readNumber(item.sizeBytes) || 0,
    createdAt: readTime(item.createdAt) || readTime(item.createdAtMs) || Date.now(),
    mimeType,
    sessionKey: readString(item.sessionKey)
  }
}

function normalizeArtifactType(type?: string, mimeType?: string): Artifact['type'] {
  if (type === 'image' || type === 'code' || type === 'text' || type === 'file') return type
  if (mimeType?.startsWith('image/')) return 'image'
  if (mimeType?.startsWith('text/')) return 'text'
  return 'file'
}

function downloadBase64(base64: string, mimeType: string, filename: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }))
  const link = document.createElement('a')
  link.rel = 'noopener noreferrer'
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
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
  <div class="artifacts-page">
    <div class="page-header">
      <h2>工件管理</h2>
      <p>查看和下载会话中产生的文件工件</p>
    </div>

    <div v-if="!gatewayStore.running" class="gateway-warning">
      <p>Gateway 未运行，无法获取工件列表</p>
      <button @click="gatewayStore.start()">启动 Gateway</button>
    </div>

    <template v-if="gatewayStore.running">
      <!-- 会话选择 -->
      <div class="session-selector">
        <label>选择会话：</label>
        <select v-model="selectedSession" :disabled="sessions === null">
          <option value="" disabled>-- 请选择会话 --</option>
          <option v-for="s in sessions" :key="s.key" :value="s.key">
            {{ s.name || s.title || s.key.slice(0, 20) + '...' }}
          </option>
        </select>
      </div>

      <div class="content-layout">
        <!-- 工件列表 -->
        <div class="artifacts-section">
          <h3>工件列表</h3>
          <div v-if="!selectedSession" class="empty"><p>请先选择一个会话</p></div>
          <div v-else-if="loading" class="loading">加载中...</div>
          <div v-else-if="artifacts.length === 0" class="empty"><p>此会话暂无工件</p></div>
          <div v-else class="artifacts-grid">
            <div
              v-for="art in artifacts"
              :key="art.id"
              class="artifact-card"
              :class="{ selected: selectedArtifact?.id === art.id }"
              @click="selectArtifact(art.id)"
            >
              <div class="artifact-icon">{{ typeIcon(art.type) }}</div>
              <div class="artifact-info">
                <span class="artifact-name">{{ art.name }}</span>
                <span class="artifact-meta">{{ typeLabel(art.type) }} · {{ formatSize(art.size) }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 工件详情 -->
        <div class="detail-section" v-if="selectedArtifact">
          <h3>工件详情</h3>
          <div v-if="detailLoading" class="loading">加载中...</div>
          <div v-else class="detail-panel">
            <div class="detail-header">
              <span class="detail-icon">{{ typeIcon(selectedArtifact.type) }}</span>
              <h4>{{ selectedArtifact.name }}</h4>
            </div>
            <div class="detail-meta">
              <div class="meta-row"><span class="label">ID：</span><span class="value mono">{{ selectedArtifact.id }}</span></div>
              <div class="meta-row"><span class="label">类型：</span><span class="value">{{ selectedArtifact.type }}</span></div>
              <div class="meta-row"><span class="label">MIME：</span><span class="value">{{ selectedArtifact.mimeType || '-' }}</span></div>
              <div class="meta-row"><span class="label">大小：</span><span class="value">{{ formatSize(selectedArtifact.size) }}</span></div>
              <div class="meta-row"><span class="label">创建时间：</span><span class="value">{{ formatTime(selectedArtifact.createdAt) }}</span></div>
            </div>
            <button @click="downloadArtifact(selectedArtifact.id)" class="download-btn">
              下载工件
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.artifacts-page { padding: 24px; max-width: 1400px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { margin: 0 0 8px; font-size: 24px; color: #fff; }
.page-header p { margin: 0; color: #888; }

.gateway-warning {
  background: #2a2a4e; padding: 16px; border-radius: 8px; margin-bottom: 24px;
  display: flex; align-items: center; gap: 16px;
}
.gateway-warning p { color: #fbbf24; margin: 0; }
.gateway-warning button { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; }

.session-selector {
  display: flex; align-items: center; gap: 12px; margin-bottom: 24px;
  background: #1a1a2e; padding: 16px; border-radius: 10px; border: 1px solid #2a2a4e;
}
.session-selector label { color: #a0a0c0; font-size: 14px; flex-shrink: 0; }
.session-selector select {
  flex: 1; padding: 10px 12px; background: #0f0f1a; border: 1px solid #2a2a4e;
  border-radius: 6px; color: #fff; font-size: 14px; cursor: pointer;
}
.session-selector select:focus { outline: none; border-color: #4a4a8e; }

.content-layout { display: grid; grid-template-columns: 1fr 380px; gap: 20px; align-items: start; }

.artifacts-section h3, .detail-section h3 { margin: 0 0 16px; font-size: 16px; color: #fff; }

.loading, .empty { text-align: center; padding: 40px 20px; color: #888; }

.artifacts-grid { display: grid; grid-template-columns: 1fr; gap: 8px; }
.artifact-card {
  display: flex; align-items: center; gap: 12px; padding: 12px 16px;
  background: #1a1a2e; border-radius: 8px; border: 1px solid #2a2a4e; cursor: pointer;
  transition: border-color 0.2s;
}
.artifact-card:hover { border-color: #4a4a8e; }
.artifact-card.selected { border-color: #6366f1; background: #2a2a4e; }
.artifact-icon { font-size: 24px; flex-shrink: 0; }
.artifact-info { display: flex; flex-direction: column; gap: 4px; overflow: hidden; }
.artifact-name { font-size: 14px; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.artifact-meta { font-size: 12px; color: #666; }

.detail-panel {
  background: #1a1a2e; padding: 24px; border-radius: 12px; border: 1px solid #2a2a4e;
}
.detail-header { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
.detail-icon { font-size: 32px; }
.detail-header h4 { margin: 0; font-size: 18px; color: #fff; word-break: break-all; }

.detail-meta { display: flex; flex-direction: column; gap: 10px; margin-bottom: 24px; }
.meta-row { font-size: 13px; }
.meta-row .label { color: #888; }
.meta-row .value { color: #e0e0e0; }
.meta-row .mono { font-family: Consolas, monospace; font-size: 12px; word-break: break-all; }

.download-btn {
  width: 100%; padding: 12px; background: #4a4a8e; border: none;
  border-radius: 8px; color: #fff; cursor: pointer; font-size: 14px;
}
.download-btn:hover { background: #5a5aae; }
</style>
