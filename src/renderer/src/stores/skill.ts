import { defineStore } from 'pinia'
import { ref } from 'vue'
import gatewayApi from '@/lib/gateway'
import { notify } from '@/composables/useNotification'

export interface Skill {
  id: string
  name: string
  description: string
  version: string
  author?: string
  enabled: boolean
  installed: boolean
  category?: string
}

export const useSkillStore = defineStore('skill', () => {
  const skills = ref<Skill[]>([])
  const installedSkills = ref<Skill[]>([])
  const loading = ref(false)
  const searching = ref(false)

  // 获取已安装技能
  async function fetchInstalledSkills() {
    loading.value = true
    try {
      const response = await gatewayApi.skills.status()
      if (response.ok && response.result) {
        installedSkills.value = normalizeSkills(response.result, true)
      } else {
        notify(`获取已安装技能失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`获取已安装技能出错: ${e}`, 'error')
    }
    loading.value = false
  }

  // 搜索技能
  async function searchSkills(query: string) {
    searching.value = true
    try {
      const response = await gatewayApi.skills.search(query)
      if (response.ok && response.result) {
        skills.value = normalizeSkills(response.result, false)
      } else {
        notify(`搜索技能失败: ${response.error || '未知错误'}`, 'error')
      }
    } catch (e) {
      notify(`搜索技能出错: ${e}`, 'error')
    }
    searching.value = false
  }

  // 安装技能
  async function installSkill(skillId: string) {
    try {
      const response = await gatewayApi.skills.install(skillId)
      if (response.ok) {
        await fetchInstalledSkills()
        notify('技能安装成功', 'success')
        return true
      }
      notify(`安装技能失败: ${response.error || '未知错误'}`, 'error')
    } catch (e) {
      notify(`安装技能出错: ${e}`, 'error')
    }
    return false
  }

  // 更新技能
  async function updateSkill(skillId: string) {
    try {
      const response = await gatewayApi.skills.update(skillId)
      if (response.ok) {
        await fetchInstalledSkills()
        notify('技能更新成功', 'success')
        return true
      }
      notify(`更新技能失败: ${response.error || '未知错误'}`, 'error')
    } catch (e) {
      notify(`更新技能出错: ${e}`, 'error')
    }
    return false
  }

  // 卸载技能
  async function uninstallSkill(skillId: string) {
    try {
      const response = await gatewayApi.skills.uninstall(skillId)
      if (response.ok) {
        await fetchInstalledSkills()
        notify('技能已卸载', 'info')
        return true
      }
      notify(`卸载技能失败: ${response.error || '未知错误'}`, 'error')
    } catch (e) {
      notify(`卸载技能出错: ${e}`, 'error')
    }
    return false
  }

  return {
    skills,
    installedSkills,
    loading,
    searching,
    fetchInstalledSkills,
    searchSkills,
    installSkill,
    updateSkill,
    uninstallSkill,
  }
})

function normalizeSkills(raw: unknown, installedDefault: boolean): Skill[] {
  const entries = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { skills?: unknown })?.skills)
      ? (raw as { skills: unknown[] }).skills
      : Array.isArray((raw as { results?: unknown })?.results)
        ? (raw as { results: unknown[] }).results
        : Array.isArray((raw as { entries?: unknown })?.entries)
          ? (raw as { entries: unknown[] }).entries
          : raw && typeof raw === 'object'
            ? Object.entries(raw as Record<string, unknown>).map(([key, value]) => ({ key, value }))
            : []

  return entries.map((entry) => {
    const item = normalizeSkillEntry(entry)
    const id = readString(item.id) || readString(item.slug) || readString(item.key) || readString(item.name) || ''
    return {
      id,
      name: readString(item.displayName) || readString(item.title) || readString(item.name) || id,
      description: readString(item.description) || '',
      version: readString(item.version) || readString(item.latestVersion) || '-',
      author: readString(item.author) || readString(item.publisher),
      enabled: item.enabled !== false && item.disabled !== true,
      installed: typeof item.installed === 'boolean' ? item.installed : installedDefault,
      category: readString(item.category)
    }
  }).filter((skill) => skill.id)
}

function normalizeSkillEntry(entry: unknown): Record<string, unknown> {
  if (entry && typeof entry === 'object' && 'key' in entry && 'value' in entry) {
    const pair = entry as { key: unknown; value: unknown }
    const value = pair.value && typeof pair.value === 'object' ? pair.value as Record<string, unknown> : {}
    return { ...value, id: pair.key, key: pair.key }
  }
  return entry && typeof entry === 'object' ? entry as Record<string, unknown> : {}
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}
