import { ref } from 'vue'
import { defineStore } from 'pinia'
import { http, urls } from '@/common/api/index.js'

/**
 * @description 疾病分类 store — 缓存病种列表，避免每次进首页都重新请求
 */
export const useDiseaseStore = defineStore(
  'disease',
  () => {
    // ========== state ==========
    /** 病种列表（已格式化为前端所需结构） */
    const categories = ref([])

    /** 是否已加载过（用于判断是否需要展示缓存数据后再静默刷新） */
    const loaded = ref(false)

    // ========== actions ==========

    /**
     * @description 从后端拉取病种列表并更新 store
     * @returns {Promise<boolean>} 是否成功
     */
    async function fetchDiseaseTypes() {
      try {
        const res = await http.get(urls.user.list)
        if (res?.success && Array.isArray(res.result)) {
          categories.value = res.result
            .sort((a, b) => a.sort - b.sort)
            .map((item) => ({
              id: item.diseaseCode,
              label: item.diseaseName,
              icon: item.icon,
              status: item.status,
              needFeature: item.needFeature,
            }))
          loaded.value = true
          return true
        }
      } catch (error) {
        console.error('[disease-store] fetchDiseaseTypes error:', error)
      }
      return false
    }

    return {
      categories,
      loaded,
      fetchDiseaseTypes,
    }
  },
  {
    // 不持久化：病种列表应每次启动后从后端获取最新数据，
    // 仅在当次会话中缓存以避免重复请求
    persist: false,
  },
)
