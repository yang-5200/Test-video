/**
 * 自定义相机插件 - JS 接口封装
 * 用于调用原生相机录制功能
 * View 组件负责预览，Module 复用 View 的会话进行录制
 */

// #ifdef APP-PLUS
const cameraModule = uni.requireNativePlugin('cardiface-camera')
// #endif

/**
 * 开始录制视频
 * @param {Object} options 配置选项
 * @param {Number} options.cameraId 摄像头ID，0=后置，1=前置，默认1
 * @param {Number} options.maxDuration 最大录制时长（秒），默认60
 * @param {Function} callback 回调函数
 */
export function startRecord(options = {}, callback) {
	// #ifdef APP-PLUS
	const defaultOptions = {
		cameraId: 1, // 前置摄像头
		maxDuration: 60
	}
	const mergedOptions = { ...defaultOptions, ...options }

	cameraModule.startRecord(mergedOptions, (res) => {
		callback && callback(res)
	})
	// #endif

	// #ifndef APP-PLUS
	console.warn('cardiface-camera 插件仅支持 App 端')
	callback && callback({ code: -1, message: '仅支持 App 端' })
	// #endif
}

/**
 * 停止录制视频
 * @param {Function} callback 回调函数
 */
export function stopRecord(callback) {
	// #ifdef APP-PLUS
	cameraModule.stopRecord({}, (res) => {
		callback && callback(res)
	})
	// #endif

	// #ifndef APP-PLUS
	console.warn('cardiface-camera 插件仅支持 App 端')
	callback && callback({ code: -1, message: '仅支持 App 端' })
	// #endif
}

/**
 * 获取相机状态
 * @param {Function} callback 回调函数
 */
export function getCameraStatus(callback) {
	// #ifdef APP-PLUS
	cameraModule.getCameraStatus({}, (res) => {
		callback && callback(res)
	})
	// #endif

	// #ifndef APP-PLUS
	console.warn('cardiface-camera 插件仅支持 App 端')
	callback && callback({ code: -1, message: '仅支持 App 端' })
	// #endif
}

export default {
	startRecord,
	stopRecord,
	getCameraStatus
}
