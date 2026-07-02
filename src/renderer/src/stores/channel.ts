import { defineStore } from 'pinia'
import { ref } from 'vue'
import gatewayApi from '@/lib/gateway'
import { notify } from '@/composables/useNotification'

export interface Channel {
  id: string
  type: string
  name: string
  enabled: boolean
  status: 'online' | 'offline' | 'error'
  accountId?: string
}

export const useChannelStore = defineStore('channel', () => {
  const channels = ref<Channel[]>([])
  const loading = ref(false)

  async function fetchChannels() {
    loading.value = true
    try {
      const response = await gatewayApi.channels.status()
      if (response.ok && response.result) {
        channels.value = normalizeChannels(response.result)
      } else {
        notify(`获取通道列表失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`获取通道列表出错: ${e}`, 'error')
    }
    loading.value = false
  }

  async function startChannel(channelId: string) {
    const channel = channels.value.find((c) => c.id === channelId)
    if (!channel) {
      notify('通道不存在', 'error')
      return
    }

    // 保存原始状态用于回滚
    const originalEnabled = channel.enabled
    const originalStatus = channel.status

    // 乐观更新
    channel.enabled = true
    channel.status = 'online'

    try {
      const response = await gatewayApi.channels.start(channel.type, channel.accountId)
      if (response.ok) {
        notify('通道已启动', 'success')
      } else {
        // 回滚
        channel.enabled = originalEnabled
        channel.status = originalStatus
        notify(`启动通道失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      // 回滚
      channel.enabled = originalEnabled
      channel.status = originalStatus
      notify(`启动通道出错: ${e}`, 'error')
    }
  }

  async function stopChannel(channelId: string) {
    const channel = channels.value.find((c) => c.id === channelId)
    if (!channel) {
      notify('通道不存在', 'error')
      return
    }

    // 保存原始状态用于回滚
    const originalEnabled = channel.enabled
    const originalStatus = channel.status

    // 乐观更新
    channel.enabled = false
    channel.status = 'offline'

    try {
      const response = await gatewayApi.channels.stop(channel.type, channel.accountId)
      if (response.ok) {
        notify('通道已停止', 'info')
      } else {
        // 回滚
        channel.enabled = originalEnabled
        channel.status = originalStatus
        notify(`停止通道失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      // 回滚
      channel.enabled = originalEnabled
      channel.status = originalStatus
      notify(`停止通道出错: ${e}`, 'error')
    }
  }

  return {
    channels,
    loading,
    fetchChannels,
    startChannel,
    stopChannel,
  }
})

function normalizeChannels(raw: unknown): Channel[] {
  const root = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {}
  const channelMap = root.channels && typeof root.channels === 'object' && !Array.isArray(root.channels)
    ? root.channels as Record<string, unknown>
    : null
  const accountMap = root.channelAccounts && typeof root.channelAccounts === 'object' && !Array.isArray(root.channelAccounts)
    ? root.channelAccounts as Record<string, unknown>
    : null
  const mapEntries: unknown[] = []

  if (channelMap) {
    for (const [channelId, value] of Object.entries(channelMap)) {
      mapEntries.push({
        ...(value && typeof value === 'object' ? value as Record<string, unknown> : {}),
        id: channelId,
        channel: channelId
      })
    }
  }
  if (accountMap) {
    for (const [channelId, accounts] of Object.entries(accountMap)) {
      if (!accounts || typeof accounts !== 'object' || Array.isArray(accounts)) continue
      for (const [accountId, value] of Object.entries(accounts as Record<string, unknown>)) {
        mapEntries.push({
          ...(value && typeof value === 'object' ? value as Record<string, unknown> : {}),
          id: channelId,
          channel: channelId,
          accountId
        })
      }
    }
  }

  const entries = mapEntries.length > 0
    ? mapEntries
    : Array.isArray(raw)
      ? raw
      : Array.isArray((raw as { channels?: unknown })?.channels)
        ? (raw as { channels: unknown[] }).channels
        : Array.isArray((raw as { accounts?: unknown })?.accounts)
          ? (raw as { accounts: unknown[] }).accounts
          : []

  return entries.map((entry) => {
    const channel = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
    const id = readString(channel.id) || readString(channel.channel) || readString(channel.channelId) || ''
    const accountId = readString(channel.accountId)
    const type = readString(channel.type) || readString(channel.channel) || id
    const status = normalizeStatus(channel.status, channel)
    return {
      id: accountId ? `${id}:${accountId}` : id,
      type,
      name: readString(channel.displayName) || readString(channel.name) || accountId || id,
      enabled: channel.enabled !== false && channel.disabled !== true,
      status,
      accountId
    }
  }).filter((channel) => channel.id)
}

function normalizeStatus(value: unknown, channel: Record<string, unknown>): Channel['status'] {
  const status = readString(value)?.toLowerCase()
  if (status === 'online' || status === 'connected' || status === 'running') return 'online'
  if (status === 'error' || status === 'failed' || status === 'unhealthy') return 'error'
  if (channel.running === true || channel.connected === true) return 'online'
  if (channel.error) return 'error'
  return 'offline'
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}
