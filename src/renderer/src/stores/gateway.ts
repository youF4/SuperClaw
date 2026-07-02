import { defineStore } from 'pinia'
import { ref } from 'vue'
import { notify } from '@/composables/useNotification'

const api = () => window.electronAPI?.gateway

export const useGatewayStore = defineStore('gateway', () => {
  const running = ref(false)
  const loading = ref(false)

  async function start() {
    loading.value = true
    try {
      const gatewayApi = api()
      if (!gatewayApi) {
        notify('Gateway API 不可用', 'error')
        loading.value = false
        return
      }
      await gatewayApi.start()
      running.value = true
      notify('Gateway 已启动', 'success')
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      notify(`Gateway 启动失败: ${msg}`, 'error')
    }
    loading.value = false
  }

  async function stop() {
    loading.value = true
    try {
      const gatewayApi = api()
      if (!gatewayApi) {
        notify('Gateway API 不可用', 'error')
        loading.value = false
        return
      }
      await gatewayApi.stop()
      running.value = false
      notify('Gateway 已停止', 'info')
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      notify(`Gateway 停止失败: ${msg}`, 'error')
    }
    loading.value = false
  }

  async function checkStatus() {
    try {
      const gatewayApi = api()
      if (!gatewayApi) {
        running.value = false
        return
      }
      const status = await gatewayApi.status()
      running.value = status
    } catch (error) {
      console.error('[Gateway] Status check failed:', error)
      running.value = false
    }
  }

  return { running, loading, start, stop, checkStatus }
})
