/**
 * 视频上传模块 - OSS 直传相关接口路径
 */
export default {
  /**
   * 初始化 OSS 直传视频上传
   * @method POST
   * @param {Object} videoUploadInitParam - 视频上传初始化参数（Body, JSON）
   * @param {string} videoUploadInitParam.fileName - 原始文件名
   * @param {string} videoUploadInitParam.fileMd5 - 文件MD5，用于断点续传查找
   * @param {number} videoUploadInitParam.totalSize - 文件总大小（字节）
   * @param {string} videoUploadInitParam.diseaseCode - 病种代码
   * @param {number} videoUploadInitParam.uploadType - 上传类型：0本地相册 1实时拍摄
   * @param {number} [videoUploadInitParam.duration] - 视频时长（秒）
   * @param {string} [videoUploadInitParam.resolution] - 视频分辨率
   * @param {string} videoUploadInitParam.format - 视频格式
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   * @typedef {Object} VideoUploadVo
   * @property {number} uploadId - 上传记录ID
   * @property {string} fileName - 原始文件名
   * @property {string} fileMd5 - 文件MD5
   * @property {string} filePath - 存储相对路径
   * @property {string} uploadMode - 上传模式：local 或 oss-direct
   * @property {boolean} directUpload - APP是否应直接上传字节到OSS
   * @property {string} bucketName - OSS存储桶名称
   * @property {string} endpoint - OSS端点
   * @property {string} objectKey - OSS对象键
   * @property {string} ossUploadId - OSS分片上传ID
   * @property {number} partSize - 推荐分片大小（字节）
   * @property {number} uploadUrlExpireSeconds - OSS签名分片URL过期秒数
   * @property {VideoUploadPartVo[]} uploadedParts - 已上传的OSS分片列表
   * @property {number} totalSize - 文件总大小（字节）
   * @property {number} uploadedSize - 已上传文件大小（字节）
   * @property {number} uploadProgress - 上传进度 0-100
   * @property {number} uploadStatus - 上传状态：0上传中 1已暂停 2已完成 3失败
   * @property {string} failReason - 失败原因
   * @property {number} checkResult - 审核结果：0未审核 1通过 2拒绝
   * @property {boolean} canResume - 是否可以继续上传
   * @property {boolean} finished - 上传是否已完成
   * @property {string} expireTime - 断点续传过期时间
   * @typedef {Object} VideoUploadPartVo
   * @property {number} partNumber - 分片编号，从1开始
   * @property {number} size - 已上传分片大小（字节）
   * @property {string} etag - 分片ETag
   */
  ossInit: "/yunpeng-api/api/v1/videoUpload/oss/init",

  /**
   * 断点续传 OSS 直传视频上传
   * @method POST
   * @param {Object} videoUploadInitParam - 视频上传初始化参数（Body, JSON）
   * @param {string} videoUploadInitParam.fileName - 原始文件名
   * @param {string} videoUploadInitParam.fileMd5 - 文件MD5，用于断点续传查找
   * @param {number} videoUploadInitParam.totalSize - 文件总大小（字节）
   * @param {string} videoUploadInitParam.diseaseCode - 病种代码
   * @param {number} videoUploadInitParam.uploadType - 上传类型：0本地相册 1实时拍摄
   * @param {number} [videoUploadInitParam.duration] - 视频时长（秒）
   * @param {string} [videoUploadInitParam.resolution] - 视频分辨率
   * @param {string} videoUploadInitParam.format - 视频格式
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   */
  ossResume: "/yunpeng-api/api/v1/videoUpload/oss/resume",

  /**
   * 重新开始 OSS 直传视频上传
   * @method POST
   * @param {number} uploadId - 上传记录ID（Query）
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   */
  ossRestart: "/yunpeng-api/api/v1/videoUpload/oss/restart",

  /**
   * 暂停 OSS 直传视频上传
   * @method POST
   * @param {number} uploadId - 上传记录ID（Query）
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   */
  ossPause: "/yunpeng-api/api/v1/videoUpload/oss/pause",

  /**
   * 完成 OSS 直传视频上传
   * @method POST
   * @param {number} uploadId - 上传记录ID（Query）
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   */
  ossComplete: "/yunpeng-api/api/v1/videoUpload/oss/complete",

  /**
   * 获取 OSS 直传视频上传状态
   * @method GET
   * @param {number} uploadId - 上传记录ID（Query）
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadVo, timestamp: number }}
   */
  ossStatus: "/yunpeng-api/api/v1/videoUpload/oss/status",

  /**
   * 获取 OSS 直传视频上传实时进度
   * @description 返回当前上传进度，范围 0-100
   * @method GET
   * @param {number} uploadId - 上传记录ID（Query）
   * @returns {{ success: boolean, message: string, code: number, result: number, timestamp: number }}
   */
  ossProgress: "/yunpeng-api/api/v1/videoUpload/oss/progress",

  /**
   * 获取 OSS 直传分片签名 URL
   * @method GET
   * @param {number} uploadId - 上传记录ID（Query）
   * @param {number} partNumber - 分片编号（Query）
   * @returns {{ success: boolean, message: string, code: number, result: VideoUploadPartUrlVo, timestamp: number }}
   * @typedef {Object} VideoUploadPartUrlVo
   * @property {number} uploadId - 上传记录ID
   * @property {string} objectKey - OSS对象键
   * @property {string} ossUploadId - OSS分片上传ID
   * @property {number} partNumber - 分片编号，从1开始
   * @property {string} method - HTTP方法
   * @property {string} uploadUrl - 签名后的OSS上传URL
   * @property {string} expireTime - URL过期时间
   */
  ossPartUrl: "/yunpeng-api/api/v1/videoUpload/oss/partUrl",
};