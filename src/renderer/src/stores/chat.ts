/**
 * Chat Store
 * 
 * 管理消息历史，支持本地缓存
 */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import gatewayApi from '@/lib/gateway'
import { cache } from '@/lib/storage'
import { notify } from '@/composables/useNotification'
import { useSessionStore } from '@/stores/session'
import type { MessageAttachment } from '@/lib/types'
import type { CachedMessage } from '../../main/store'

export interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: number
  attachments?: MessageAttachment[]
}

export const useChatStore = defineStore('chat', () => {
  const messages = ref<Message[]>([])
  const loading = ref(false)
  const streaming = ref(false)

  /**
   * 获取消息历史（优先使用缓存）
   */
  // 当前正在获取的 sessionKey，用于取消过期请求
  let pendingFetchSession: string | null = null

  async function fetchHistory(sessionKey: string, limit = 50) {
    // 标记当前请求的会话，如果后续有新的 fetchHistory 调用，旧的会被忽略
    pendingFetchSession = sessionKey
    loading.value = true

    try {
      // 1. 先读取本地缓存
      const cached = await cache.getMessages(sessionKey)
      if (cached.length > 0) {
        messages.value = cached as Message[]
        loading.value = false

        // 2. 后台静默更新（仅在仍是同一会话时有效）
        updateInBackground(sessionKey)
        return
      }

      // 3. 无缓存，直接请求服务器
      const response = await gatewayApi.chat.history(sessionKey, limit)
      // 检查在请求过程中是否切换了会话
      if (pendingFetchSession !== sessionKey) return

      if (response.ok && response.result) {
        messages.value = response.result as Message[]

        // 4. 保存到缓存
        await cache.saveMessages(sessionKey, messages.value as CachedMessage[])
        await cache.updateLastSync(sessionKey)
      } else {
        notify(`获取消息历史失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      if (pendingFetchSession === sessionKey) {
        notify(`获取消息历史出错: ${e}`, 'error')
      }
    }

    if (pendingFetchSession === sessionKey) {
      loading.value = false
    }
  }

  /**
   * 后台静默更新
   */
  async function updateInBackground(sessionKey: string) {
    const guardKey = sessionKey

    const lastMessage = messages.value[messages.value.length - 1]
    if (!lastMessage) return

    const lastSyncAt = await cache.getLastSync(sessionKey)
    const now = Date.now()

    // 如果 5 分钟内已同步过，跳过
    if (now - lastSyncAt < 5 * 60 * 1000) {
      return
    }

    try {
      // 请求最新消息
      const response = await gatewayApi.chat.history(sessionKey, 100)
      // 在异步返回时检查会话是否已切换
      if (guardKey !== useSessionStore().currentSessionKey) return

      if (response.ok && response.result) {
        const serverMessages = response.result as Message[]
        
        // 使用 ID 比对找出新消息（而不是基于长度）
        const localIds = new Set(messages.value.map(m => m.id))
        const newMessages = serverMessages.filter(m => !localIds.has(m.id))
        
        // 合并新消息
        if (newMessages.length > 0) {
          messages.value.push(...newMessages)
          
          // 更新缓存
          await cache.saveMessages(sessionKey, messages.value as CachedMessage[])
        }
        
        await cache.updateLastSync(sessionKey)
      }
    } catch (e) {
      // 静默失败，不影响用户体验
      console.error('后台更新失败:', e)
    }
  }

  /**
   * 标准化消息对象
   */
  function normalizeMessage(raw: unknown): Message {
    if (typeof raw === 'string') {
      return {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: raw,
        createdAt: Date.now()
      }
    }
    const obj = raw as Record<string, unknown>
    return {
      id: (obj.id as string) || `assistant-${Date.now()}`,
      role: (obj.role as Message['role']) || 'assistant',
      content: (obj.content as string) || JSON.stringify(obj),
      createdAt: (obj.createdAt as number) || Date.now(),
      attachments: obj.attachments as Message['attachments'] | undefined
    }
  }

  async function applyServerHistory(sessionKey: string, serverMessages: Message[]) {
    await cache.saveMessages(sessionKey, serverMessages as CachedMessage[])
    await cache.updateLastSync(sessionKey)
    if (useSessionStore().currentSessionKey === sessionKey) {
      messages.value = serverMessages
    }
  }

  function assistantMessageCount(items: Message[]) {
    return items.filter((message) => message.role === 'assistant').length
  }

  async function pollForAssistantResponse(sessionKey: string, assistantCountBefore: number) {
    const attempts = 15
    const intervalMs = 2000

    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await new Promise(resolve => setTimeout(resolve, intervalMs))
      }

      const response = await gatewayApi.chat.history(sessionKey, 100)
      if (!response.ok || !response.result) continue

      const serverMessages = response.result as Message[]
      const hasAssistantResponse = assistantMessageCount(serverMessages) > assistantCountBefore

      if (serverMessages.length >= messages.value.length || hasAssistantResponse) {
        await applyServerHistory(sessionKey, serverMessages)
      }

      if (hasAssistantResponse) return true
    }

    return false
  }

  /**
   * 发送消息
   */
  async function sendMessage(sessionKey: string, text: string) {
    const assistantCountBefore = assistantMessageCount(messages.value)

    // 添加用户消息
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: Date.now()
    }
    messages.value.push(userMessage)

    // 立即保存到缓存
    await cache.appendMessage(sessionKey, userMessage as CachedMessage)

    // 发送到 Gateway
    streaming.value = true
    try {
      const response = await gatewayApi.chat.send(sessionKey, text)
      if (response.ok) {
        const received = await pollForAssistantResponse(sessionKey, assistantCountBefore)
        if (!received) {
          notify('消息已提交，但暂未收到模型回复。请检查模型/API Key 配置，或稍后刷新会话。', 'info')
        }
      } else {
        notify(`发送消息失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`发送消息出错: ${e}`, 'error')
    } finally {
      streaming.value = false
    }
  }

  /**
   * 终止消息
   */
  async function abort(sessionKey: string) {
    try {
      await gatewayApi.chat.abort(sessionKey)
    } catch (e) {
      notify(`终止消息失败: ${e}`, 'error')
    }
    streaming.value = false
  }

  /**
   * 添加实时消息（WebSocket）
   */
  async function addRealtimeMessage(msg: unknown) {
    try {
      const msgObj = msg as Record<string, unknown>
      
      // 去重
      if (msgObj?.id && messages.value.some((m) => m.id === msgObj.id)) {
        return
      }

      const message = normalizeMessage(msg)
      messages.value.push(message)

      // 保存到缓存
      const sessionKey = await cache.getCurrentSession()
      if (sessionKey) {
        await cache.appendMessage(sessionKey, message as CachedMessage)
      }
    } catch (e) {
      // 静默失败，WebSocket 消息处理不应中断
      console.error('[Chat] 添加实时消息失败:', e)
    }
  }

  /**
   * 清空消息
   */
  function clear() {
    messages.value = []
  }

  return {
    messages,
    loading,
    streaming,
    fetchHistory,
    sendMessage,
    addRealtimeMessage,
    abort,
    clear
  }
})
