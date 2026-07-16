<script setup>
import { onLaunch, onShow, onHide } from '@dcloudio/uni-app'
import { UploadCache } from '@/common/utils/uploadVideo.js'

onLaunch(() => {
  console.log('App Launch')

  /* 冷启动时清除所有视频上传缓存（避免用户杀进程后恢复旧任务）
   * 设计原则：
   * 1. 用户主动杀进程/清内存 = 放弃所有未完成任务
   * 2. 应用冷启动 = 全新开始，不应恢复旧的上传状态
   * 3. 只有在应用运行期间暂停的任务才能恢复
   */
  UploadCache.clearAll()
  console.log('[App] 冷启动，已清除所有视频上传缓存')

  // #ifdef H5 || APP-PLUS
  // H5 端 uni-app 框架会自动设置 html 的 font-size 用于 rpx→rem 转换（系数为 32）。
  // 此处不需要额外设置，框架已处理。UnoCSS 通过 uno.config.js 中的 transformer 适配框架的 rem 基准。
  // #endif
})

onShow(() => {
  console.log('App Show')
})

onHide(() => {
  console.log('App Hide')
})
</script>

<style lang="scss">
/* 每个页面公共 css */
/* #ifndef APP-NVUE */
@import '@/common/style/base.scss';
@import '@/common/style/icon.css';
/* #endif */
</style>
