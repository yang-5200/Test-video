import { reactive } from 'vue'
import { CuNavBarHeight } from '@/common/style/variables.js'

/**
 * @description 系统信息相关 hook（状态栏高度、导航栏高度、TabBar 页面内容区等）
 */
export function useSystemUtil() {
  const systemInfo = reactive(uni.getSystemInfoSync())

  let statusBarHeight = 0
  // #ifdef H5
  statusBarHeight = 0
  // #endif
  // #ifndef H5
  statusBarHeight = systemInfo.statusBarHeight
  // #endif

  const safeBottom = systemInfo.safeAreaInsets?.bottom ?? 0
  const narBarHeight = uni.upx2px(88) + statusBarHeight

  return {
    systemInfo,
    statusBarHeight,
    /** 屏幕可用高度（px） */
    windowHeight: systemInfo.windowHeight,
    tabbarPageContentHeight: `--tabbar-page-content-height:calc(100vh - ${uni.upx2px(CuNavBarHeight)}px - 50px - ${systemInfo.statusBarHeight}px - ${safeBottom}px);`,
    /** 状态栏 + 导航内容区总高度（px） */
    narBarHeight,
  }
}

export default useSystemUtil
