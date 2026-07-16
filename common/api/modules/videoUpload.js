/**
 * 视频上传相关接口路径
 * 生产环境使用 OSS 直传前缀 /api/v1/videoUpload/oss
 * 测试环境如需走本地分片，把 OSS_PREFIX 改为 '/api/v1/videoUpload' 即可
 */
const OSS_PREFIX = '/api/v1/videoUpload/oss'

export default {
	/** 初始化 OSS 直传视频上传 - 新选视频时调用 */
	init: `${OSS_PREFIX}/init`,
	/** 继续 OSS 直传视频上传 - 暂停后继续上传时调用 */
	resume: `${OSS_PREFIX}/resume`,
	/** 重新开始 OSS 直传视频上传 - 上传失败后重试时调用 */
	restart: `${OSS_PREFIX}/restart`,
	/** 获取 OSS 直传分片签名 URL */
	partUrl: `${OSS_PREFIX}/partUrl`,
	/** 完成 OSS 直传视频上传 */
	complete: `${OSS_PREFIX}/complete`,
	/** 暂停 OSS 直传视频上传 */
	pause: `${OSS_PREFIX}/pause`,
	/** 获取 OSS 直传视频上传状态 */
	status: `${OSS_PREFIX}/status`,
	/* chunk 仅测试环境本地分片使用，生产环境 OSS 模式下会被 Filter 拦截 */
	chunk: '/api/v1/videoUpload/chunk',
}
