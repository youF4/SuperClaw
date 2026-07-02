<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import { useGatewayStore } from './stores/gateway'

const gatewayStore = useGatewayStore()

onMounted(async () => {
  await gatewayStore.checkStatus()
})
</script>

<template>
  <RouterView />
</template>

<style>
@import './styles/shared.css';

* { margin: 0; padding: 0; box-sizing: border-box; }
html, body, #app { width: 100%; height: 100%; overflow: hidden; }
</style>
