import { defineStore } from 'pinia'
import { ref } from 'vue'
import gatewayApi from '@/lib/gateway'
import { notify } from '@/composables/useNotification'

export interface Provider {
  id: string
  name: string
  type: string
  configured: boolean
  models: string[]
  baseUrl?: string
  status?: string
}

const DEFAULT_PROVIDERS: Provider[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    type: 'openai',
    configured: false,
    models: ['gpt-5.5', 'gpt-5.5-pro'],
    baseUrl: 'https://api.openai.com/v1'
  }
]

export const useProviderStore = defineStore('provider', () => {
  const providers = ref<Provider[]>([])
  const loading = ref(false)

  async function fetchProviders() {
    loading.value = true
    try {
      const response = await gatewayApi.models.list()
      if (response.ok && response.result) {
        // 从模型列表提取 provider 信息
        const modelList = normalizeModelList(response.result)
        const providerMap = new Map<string, Provider>()
        
        modelList.forEach(model => {
          if (!providerMap.has(model.provider)) {
            providerMap.set(model.provider, {
              id: model.provider,
              name: getProviderName(model.provider),
              type: model.provider,
              configured: false,
              baseUrl: model.baseUrl,
              models: [],
            })
          }
          providerMap.get(model.provider)!.models.push(model.id)
        })

        for (const provider of DEFAULT_PROVIDERS) {
          if (!providerMap.has(provider.id)) {
            providerMap.set(provider.id, { ...provider, models: [...provider.models] })
          }
        }
        
        providers.value = Array.from(providerMap.values())
      } else {
        notify(`获取模型列表失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`获取模型列表出错: ${e}`, 'error')
    }
    loading.value = false
  }

  async function checkAuthStatus() {
    // 如果 providers 为空，先获取 providers
    if (providers.value.length === 0) {
      await fetchProviders()
    }

    // 再次检查，如果仍然为空则跳过
    if (providers.value.length === 0) {
      return
    }

    try {
      const response = await gatewayApi.models.authStatus()
      if (response.ok && response.result) {
        const status = normalizeAuthStatus(response.result)
        const configuredByConfig = await fetchConfiguredProvidersFromConfig()
        providers.value.forEach(p => {
          const providerStatus = status.get(p.id)
          p.status = providerStatus
          p.configured = configuredByConfig.has(p.id) || isConfiguredStatus(providerStatus)
        })
      } else {
        notify(`获取认证状态失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`获取认证状态出错: ${e}`, 'error')
    }
  }

  return {
    providers,
    loading,
    fetchProviders,
    checkAuthStatus,
  }
})

function normalizeModelList(raw: unknown): Array<{ provider: string; id: string; baseUrl?: string }> {
  const models = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { models?: unknown })?.models)
      ? (raw as { models: unknown[] }).models
      : []

  return models
    .map((entry) => {
      const model = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
      const id = readString(model.id) || readString(model.model) || readString(model.name)
      const provider = readString(model.provider)
        || (id && id.includes('/') ? id.split('/')[0] : undefined)
      const baseUrl = readString(model.baseUrl) || readString(model.defaultBaseUrl)
      return provider && id ? { provider, id, baseUrl } : null
    })
    .filter((entry): entry is { provider: string; id: string; baseUrl?: string } => entry !== null)
}

function normalizeAuthStatus(raw: unknown): Map<string, string> {
  const status = new Map<string, string>()
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'boolean') {
        status.set(key, value ? 'ok' : 'missing')
      }
    }
  }

  const providers = Array.isArray((raw as { providers?: unknown })?.providers)
    ? (raw as { providers: unknown[] }).providers
    : []
  for (const entry of providers) {
    const provider = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const id = readString(provider.provider) || readString(provider.id)
    const providerStatus = readString(provider.status)
    if (id && providerStatus) {
      status.set(id, providerStatus)
    }
  }
  return status
}

async function fetchConfiguredProvidersFromConfig(): Promise<Set<string>> {
  const configured = new Set<string>()
  const response = await gatewayApi.config.get()
  if (!response.ok || !response.result) return configured

  const config = readObject((response.result as { config?: unknown }).config)
    || readObject(response.result)
  const models = readObject(config?.models)
  const providers = readObject(models?.providers)
  if (!providers) return configured

  for (const [providerId, providerConfig] of Object.entries(providers)) {
    const provider = readObject(providerConfig)
    if (!provider) continue
    if (hasConfiguredCredential(provider.apiKey) || hasConfiguredCredential(provider.api_key)) {
      configured.add(providerId)
    }
  }

  return configured
}

function isConfiguredStatus(status: string | undefined): boolean {
  return status === 'ok' || status === 'healthy' || status === 'configured' || status === 'valid'
}

function hasConfiguredCredential(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0
  return Boolean(value && typeof value === 'object')
}

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function getProviderName(id: string): string {
  const names: Record<string, string> = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    google: 'Google AI',
    moonshot: 'Moonshot (Kimi)',
    deepseek: 'DeepSeek',
    zhipu: '智谱 AI',
    alibaba: '阿里云通义',
    baidu: '百度文心',
    minimax: 'MiniMax',
  }
  return names[id] || id
}
