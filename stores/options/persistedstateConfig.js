/**
 * @description pinia 持久化插件配置，使用 uni.storage 作为存储后端
 */
export default {
	storage: {
		getItem: (key) => uni.getStorageSync(key),
		setItem: (key, data) => uni.setStorageSync(key, data),
		removeItem(key) {
			uni.removeStorageSync(key)
		},
		clear() {
			uni.clearStorage()
		},
	},
}
