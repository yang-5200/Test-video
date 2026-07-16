/**
 * snail-upload-slice 插件入口
 * 支持全局注册组件 + 导出工具类
 */
import SnailUploadSlice from './components/snail-upload-slice/snail-upload-slice.vue'
import { SliceUploader, UPLOAD_STATUS } from './js_sdk/upload-slice.js'

/**
 * Vue 插件安装方法
 * app.use(SnailUploadSlicePlugin) 全局注册组件
 */
const SnailUploadSlicePlugin = {
  install(Vue) {
    Vue.component('snail-upload-slice', SnailUploadSlice)
  },
}

export {
  SnailUploadSlice,        // 组件
  SliceUploader,           // 核心上传类（可单独使用）
  UPLOAD_STATUS,           // 状态枚举
  SnailUploadSlicePlugin,  // Vue 插件
}

export default SnailUploadSlicePlugin
