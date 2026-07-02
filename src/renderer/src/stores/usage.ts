import { defineStore } from 'pinia'
import { ref } from 'vue'
import gatewayApi from '@/lib/gateway'
import { notify } from '@/composables/useNotification'

export interface UsageStats {
  totalTokens: number
  inputTokens: number
  outputTokens: number
  totalCost: number
  byModel: Record<string, { tokens: number; cost: number }>
  byDay: Array<{ date: string; tokens: number; cost: number }>
}

export const useUsageStore = defineStore('usage', () => {
  const stats = ref<UsageStats | null>(null)
  const loading = ref(false)

  async function fetchStats() {
    loading.value = true

    try {
      const statusRes = await gatewayApi.usage.status()
      if (statusRes.ok && statusRes.result) {
        stats.value = normalizeUsageStats(statusRes.result)
      } else {
        notify(`获取用量统计失败: ${statusRes.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`获取用量统计出错: ${e}`, 'error')
    }

    loading.value = false
  }

  return {
    stats,
    loading,
    fetchStats,
  }
})

function normalizeUsageStats(raw: unknown): UsageStats {
  const obj = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const summary = readObject(obj.summary) || readObject(obj.total) || obj
  const byModel = normalizeModelStats(obj.byModel ?? obj.models ?? obj.providers)
  const byDay = normalizeDayStats(obj.byDay ?? obj.days ?? obj.daily)

  return {
    totalTokens: readNumber(summary.totalTokens) || readNumber(summary.tokens) || 0,
    inputTokens: readNumber(summary.inputTokens) || readNumber(summary.promptTokens) || 0,
    outputTokens: readNumber(summary.outputTokens) || readNumber(summary.completionTokens) || 0,
    totalCost: readNumber(summary.totalCost) || readNumber(summary.cost) || 0,
    byModel,
    byDay
  }
}

function normalizeModelStats(raw: unknown): Record<string, { tokens: number; cost: number }> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const out: Record<string, { tokens: number; cost: number }> = {}
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const item = readObject(value) || {}
      out[key] = {
        tokens: readNumber(item.tokens) || readNumber(item.totalTokens) || 0,
        cost: readNumber(item.cost) || readNumber(item.totalCost) || 0
      }
    }
    return out
  }

  if (Array.isArray(raw)) {
    return Object.fromEntries(raw.map((entry) => {
      const item = readObject(entry) || {}
      const key = readString(item.model) || readString(item.provider) || readString(item.name) || 'unknown'
      return [key, {
        tokens: readNumber(item.tokens) || readNumber(item.totalTokens) || 0,
        cost: readNumber(item.cost) || readNumber(item.totalCost) || 0
      }]
    }))
  }

  return {}
}

function normalizeDayStats(raw: unknown): Array<{ date: string; tokens: number; cost: number }> {
  if (!Array.isArray(raw)) return []
  return raw.map((entry) => {
    const item = readObject(entry) || {}
    return {
      date: readString(item.date) || readString(item.day) || '-',
      tokens: readNumber(item.tokens) || readNumber(item.totalTokens) || 0,
      cost: readNumber(item.cost) || readNumber(item.totalCost) || 0
    }
  })
}

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
