<script setup lang="ts">
import { ref, onMounted } from 'vue'
import gatewayApi from '@/lib/gateway'
import { useGatewayStore } from '@/stores/gateway'
import { notify } from '@/composables/useNotification'

const gatewayStore = useGatewayStore()

const reloading = ref(false)

onMounted(async () => {
  await gatewayStore.checkStatus()
})

async function reloadSecrets() {
  reloading.value = true
  const res = await gatewayApi.secrets.reload()
  if (res.ok) {
    const warningCount = typeof (res.result as { warningCount?: unknown })?.warningCount === 'number'
      ? (res.result as { warningCount: number }).warningCount
      : 0
    notify(warningCount > 0 ? `密钥已重新加载，发现 ${warningCount} 个警告` : '密钥已重新加载', 'success')
  } else {
    notify(`重新加载失败: ${res.error || '未知错误'}`, 'error')
  }
  reloading.value = false
}
</script>

<template>
  <div class="secrets-page">
    <div class="page-header">
      <h2>密钥管理</h2>
      <p>管理 API Key 和凭证</p>
    </div>

    <div v-if="!gatewayStore.running" class="gateway-warning">
      <p>Gateway 未运行</p>
      <button @click="gatewayStore.start()">启动 Gateway</button>
    </div>

    <template v-if="gatewayStore.running">
      <div class="actions-bar">
        <button @click="reloadSecrets" :disabled="reloading" class="refresh-btn">
          {{ reloading ? '加载中...' : '重新加载密钥' }}
        </button>
      </div>

      <div class="unsupported-card">
        <h3>当前版本不支持密钥列表</h3>
        <p>内置 OpenClaw Gateway 只提供重新加载密钥和命令运行时解析密钥的接口，没有返回全部密钥状态的接口。</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.secrets-page { padding: 24px; max-width: 1200px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { margin: 0 0 8px; font-size: 24px; color: #fff; }
.page-header p { margin: 0; color: #888; }

.gateway-warning {
  background: #2a2a4e; padding: 16px; border-radius: 8px; margin-bottom: 24px;
  display: flex; align-items: center; gap: 16px;
}
.gateway-warning p { color: #fbbf24; margin: 0; }
.gateway-warning button { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; }

.actions-bar { margin-bottom: 16px; }
.refresh-btn { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; font-size: 13px; }
.refresh-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.loading, .empty { text-align: center; padding: 60px 20px; color: #888; }

.unsupported-card {
  background: #1a1a2e; padding: 20px; border-radius: 8px; border: 1px solid #2a2a4e;
}
.unsupported-card h3 { margin: 0 0 8px; font-size: 15px; color: #fff; }
.unsupported-card p { margin: 0; color: #a0a0c0; font-size: 13px; line-height: 1.6; }

.secrets-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); gap: 12px; }
.secret-card {
  background: #1a1a2e; border-radius: 12px; border: 1px solid #2a2a4e; overflow: hidden;
}
.secret-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px; background: #2a2a4e;
}
.secret-header h3 { margin: 0; font-size: 15px; color: #fff; }
.secret-type { font-size: 11px; color: #888; background: #0f0f1a; padding: 4px 8px; border-radius: 4px; }
.secret-body { padding: 16px 20px; }
.secret-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 13px; }
.secret-row:last-child { margin-bottom: 0; }
.secret-row .label { color: #888; flex-shrink: 0; }
.secret-row .value { color: #e0e0e0; }
.secret-row code { color: #60a5fa; font-size: 12px; word-break: break-all; }

.badge { padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 500; }
.badge.configured { background: rgba(34, 197, 94, 0.2); color: #22c55e; }
.badge.unconfigured { background: rgba(107, 114, 128, 0.2); color: #9ca3af; }
</style>
