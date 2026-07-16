import { defineStore } from 'pinia'
import persistedstateConfig from './options/persistedstateConfig.js'

/**
 * @description 应用全局状态 store
 */
export const useAppStore = defineStore('app', {
  state: () => ({
    // 移除 locale 相关状态
  }),
  actions: {
    // 移除 setLocale 方法
  },
  persist: {
    ...persistedstateConfig,
    pick: [],  // 不持久化任何字段
  },
})
