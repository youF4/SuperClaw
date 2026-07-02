<script setup lang="ts">
import { onMounted } from 'vue'
import { useGatewayStore } from '@/stores/gateway'

const gatewayStore = useGatewayStore()

onMounted(async () => {
  await gatewayStore.checkStatus()
})
</script>

<template>
  <div class="push-page">
    <div class="page-header">
      <h2>推送通知</h2>
      <p>管理 Web 推送通知和 APNs 配置</p>
    </div>

    <div v-if="!gatewayStore.running" class="gateway-warning">
      <p>Gateway 未运行</p>
      <button @click="gatewayStore.start()">启动 Gateway</button>
    </div>

    <div v-if="gatewayStore.running" class="content">
      <section class="section">
        <h3>浏览器推送</h3>
        <div class="unsupported-card">
          <h4>当前内置 Gateway 不支持 Web Push</h4>
          <p>这个 OpenClaw Gateway 版本没有导出 `push.web.*` RPC，桌面端也没有配套 Service Worker。推送通知功能暂时不可用。</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.push-page { padding: 24px; max-width: 1200px; }
.page-header { margin-bottom: 24px; }
.page-header h2 { margin: 0 0 8px; font-size: 24px; color: #fff; }
.page-header p { margin: 0; color: #888; }

.gateway-warning {
  background: #2a2a4e; padding: 16px; border-radius: 8px; margin-bottom: 24px;
  display: flex; align-items: center; gap: 16px;
}
.gateway-warning p { color: #fbbf24; margin: 0; }
.gateway-warning button { padding: 8px 16px; background: #4a4a8e; border: none; border-radius: 6px; color: #fff; cursor: pointer; }

.loading { text-align: center; padding: 60px 20px; color: #888; }

.section { margin-bottom: 32px; }
.section h3 { margin: 0 0 16px; font-size: 18px; color: #fff; }

.info-card {
  background: #1a1a2e; padding: 24px; border-radius: 12px; border: 1px solid #2a2a4e;
}
.unsupported-card {
  background: #1a1a2e; padding: 20px; border-radius: 8px; border: 1px solid #2a2a4e;
}
.unsupported-card h4 { margin: 0 0 8px; color: #fff; font-size: 15px; }
.unsupported-card p { margin: 0; color: #a0a0c0; font-size: 13px; line-height: 1.6; }
.info-row { display: flex; align-items: flex-start; gap: 12px; padding: 8px 0; }
.info-row .label { color: #888; font-size: 14px; flex-shrink: 0; }
.info-row .value { color: #e0e0e0; font-size: 13px; word-break: break-all; }
.info-row .mono { font-family: Consolas, monospace; font-size: 12px; }

.desc { color: #a0a0c0; font-size: 14px; margin: 0 0 16px; line-height: 1.6; }
.sub-status { margin-bottom: 16px; }
.badge { padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 500; }
.badge.subscribed { background: rgba(34, 197, 94, 0.2); color: #22c55e; }
.badge.unsubscribed { background: rgba(107, 114, 128, 0.2); color: #9ca3af; }

.actions { display: flex; gap: 12px; }
.action-btn { padding: 10px 20px; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; }
.action-btn.primary { background: #4a4a8e; color: #fff; }
.action-btn.danger { background: #ef4444; color: #fff; }
.tauri-notice { background: #2a2a4e; padding: 12px 16px; border-radius: 8px; color: #fbbf24; font-size: 13px; margin-bottom: 16px; }
</style>
