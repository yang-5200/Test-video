import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'

/**
 * @description 隐藏 TabBar 的 Hook
 */
export function useTabBar() {
	onLoad(() => {
		uni.hideTabBar()
	})
	return
}
