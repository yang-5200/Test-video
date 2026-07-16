/**
 * snail-upload-slice 核心分片上传工具类
 * 支持：分片上传、断点续传、并发控制、进度回调
 */

// 默认配置
const DEFAULT_OPTIONS = {
  chunkSize: 2 * 1024 * 1024, // 每片大小，默认 2MB
  concurrency: 3,              // 并发上传数
  retryCount: 3,               // 失败重试次数
  retryDelay: 1000,            // 重试间隔(ms)
  withCredentials: false,      // 是否携带 cookie
  headers: {},                 // 自定义请求头
  data: {},                    // 附加表单数据
  // API 相关
  checkApi: '',                // 校验文件/断点接口（GET，返回已上传的分片信息）
  uploadApi: '',               // 分片上传接口（POST）
  mergeApi: '',                // 合并分片接口（POST）
  // 请求字段名配置
  fileField: 'file',           // 文件字段名
  chunkField: 'chunk',         // 分片文件字段名
  chunkIndexField: 'chunkIndex', // 分片索引字段名
  chunkTotalField: 'chunkTotal', // 总片数字段名
  fileHashField: 'fileHash',   // 文件 hash 字段名
  fileNameField: 'fileName',   // 文件名字段名
  fileSizeField: 'fileSize',   // 文件大小字段名
}

/**
 * 生成简单 hash（基于文件名+大小+修改时间）
 * 注意：uniapp 无法直接读取二进制计算 MD5，此处用轻量标识代替
 * 若需严格 MD5，可引入 spark-md5 并在 checkApi 前完成计算
 */
function generateFileHash(file) {
  const str = `${file.name || file.path}_${file.size}_${file.lastModified || Date.now()}`
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(16) + '_' + file.size
}

/**
 * 延迟函数
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 上传状态枚举
 */
export const UPLOAD_STATUS = {
  PENDING: 'pending',       // 等待中
  CHECKING: 'checking',     // 校验中（秒传/断点检测）
  UPLOADING: 'uploading',   // 上传中
  MERGING: 'merging',       // 合并中
  SUCCESS: 'success',       // 成功
  PAUSED: 'paused',         // 暂停
  ERROR: 'error',           // 失败
  CANCELED: 'canceled',     // 已取消
}

/**
 * 核心上传类
 */
export class SliceUploader {
  constructor(options = {}) {
    this.options = Object.assign({}, DEFAULT_OPTIONS, options)
    this._reset()
  }

  _reset() {
    this.status = UPLOAD_STATUS.PENDING
    this.fileHash = ''
    this.chunks = []          // 所有分片信息
    this.uploadedChunks = []  // 已上传分片索引集合
    this.progress = 0         // 总进度 0~100
    this._paused = false
    this._canceled = false
    this._activeRequests = 0
    this._taskQueue = []
  }

  /**
   * 开始上传
   * @param {Object} file  uni.chooseFile 返回的 file 对象，需含 path/size/name
   * @param {Object} opts  可覆盖实例选项
   */
  async start(file, opts = {}) {
    const options = Object.assign({}, this.options, opts)
    this._reset()
    this._options = options
    this._file = file

    try {
      // 1. 生成文件 hash
      this.fileHash = generateFileHash(file)
      const fileName = file.name || file.path.split('/').pop()
      const fileSize = file.size
      const chunkSize = options.chunkSize
      const chunkTotal = Math.ceil(fileSize / chunkSize)

      // 2. 构建分片列表
      this.chunks = Array.from({ length: chunkTotal }, (_, index) => ({
        index,
        start: index * chunkSize,
        end: Math.min((index + 1) * chunkSize, fileSize),
        status: 'pending', // pending | uploading | done | error
        progress: 0,
        retryCount: 0,
      }))

      this._fileName = fileName
      this._fileSize = fileSize
      this._chunkTotal = chunkTotal

      // 3. 校验断点（若配置了 checkApi）
      if (options.checkApi) {
        this.status = UPLOAD_STATUS.CHECKING
        this._emitStatus()

        const checkResult = await this._checkFile(options, fileName)
        // checkResult 格式：{ uploaded: true } 秒传 或 { uploadedChunks: [0,1,2,...] }
        if (checkResult && checkResult.uploaded) {
          // 秒传
          this.progress = 100
          this.status = UPLOAD_STATUS.SUCCESS
          this._emitProgress(100)
          this._emitStatus()
          this._emitSuccess(checkResult)
          return checkResult
        }
        if (checkResult && Array.isArray(checkResult.uploadedChunks)) {
          this.uploadedChunks = checkResult.uploadedChunks
          // 标记已上传分片
          this.uploadedChunks.forEach(idx => {
            if (this.chunks[idx]) {
              this.chunks[idx].status = 'done'
              this.chunks[idx].progress = 100
            }
          })
        }
      }

      // 4. 上传分片
      this.status = UPLOAD_STATUS.UPLOADING
      this._emitStatus()
      await this._uploadChunks(options, fileName, fileSize, chunkTotal)

      if (this._canceled) return
      if (this._paused) return

      // 5. 合并分片
      if (options.mergeApi) {
        this.status = UPLOAD_STATUS.MERGING
        this._emitStatus()
        const mergeResult = await this._mergeChunks(options, fileName, fileSize, chunkTotal)
        this.progress = 100
        this.status = UPLOAD_STATUS.SUCCESS
        this._emitProgress(100)
        this._emitStatus()
        this._emitSuccess(mergeResult)
        return mergeResult
      } else {
        this.progress = 100
        this.status = UPLOAD_STATUS.SUCCESS
        this._emitProgress(100)
        this._emitStatus()
        this._emitSuccess({})
      }
    } catch (err) {
      if (!this._canceled && !this._paused) {
        this.status = UPLOAD_STATUS.ERROR
        this._emitStatus()
        this._emitError(err)
      }
      throw err
    }
  }

  /**
   * 暂停上传
   */
  pause() {
    this._paused = true
    this.status = UPLOAD_STATUS.PAUSED
    this._emitStatus()
  }

  /**
   * 继续上传（从断点恢复）
   */
  async resume() {
    if (this.status !== UPLOAD_STATUS.PAUSED) return
    this._paused = false
    this.status = UPLOAD_STATUS.UPLOADING
    this._emitStatus()
    try {
      await this._uploadChunks(this._options, this._fileName, this._fileSize, this._chunkTotal)
      if (this._paused || this._canceled) return
      if (this._options.mergeApi) {
        this.status = UPLOAD_STATUS.MERGING
        this._emitStatus()
        const mergeResult = await this._mergeChunks(this._options, this._fileName, this._fileSize, this._chunkTotal)
        this.progress = 100
        this.status = UPLOAD_STATUS.SUCCESS
        this._emitProgress(100)
        this._emitStatus()
        this._emitSuccess(mergeResult)
      } else {
        this.progress = 100
        this.status = UPLOAD_STATUS.SUCCESS
        this._emitProgress(100)
        this._emitStatus()
        this._emitSuccess({})
      }
    } catch (err) {
      if (!this._canceled && !this._paused) {
        this.status = UPLOAD_STATUS.ERROR
        this._emitStatus()
        this._emitError(err)
      }
    }
  }

  /**
   * 取消上传
   */
  cancel() {
    this._canceled = true
    this._paused = false
    this.status = UPLOAD_STATUS.CANCELED
    this._emitStatus()
    this._reset()
  }

  /**
   * 绑定回调
   * @param {'progress'|'status'|'success'|'error'} event
   * @param {Function} fn
   */
  on(event, fn) {
    if (!this._listeners) this._listeners = {}
    this._listeners[event] = fn
    return this
  }

  // ==================== 内部方法 ====================

  async _checkFile(options, fileName) {
    return new Promise((resolve, reject) => {
      uni.request({
        url: options.checkApi,
        method: 'GET',
        header: options.headers,
        data: {
          [options.fileHashField]: this.fileHash,
          [options.fileNameField]: fileName,
          [options.fileSizeField]: this._fileSize,
        },
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res.data)
          } else {
            resolve(null)
          }
        },
        fail: () => resolve(null),
      })
    })
  }

  async _uploadChunks(options, fileName, fileSize, chunkTotal) {
    const pendingChunks = this.chunks.filter(c => c.status !== 'done')
    const queue = [...pendingChunks]

    return new Promise((resolve, reject) => {
      let completedCount = this.uploadedChunks.length
      let errorOccurred = false

      const next = () => {
        if (this._paused || this._canceled) {
          resolve()
          return
        }
        if (errorOccurred) return
        if (queue.length === 0 && this._activeRequests === 0) {
          resolve()
          return
        }

        while (this._activeRequests < options.concurrency && queue.length > 0) {
          const chunk = queue.shift()
          this._activeRequests++
          chunk.status = 'uploading'

          this._uploadSingleChunk(options, chunk, fileName, fileSize, chunkTotal)
            .then(() => {
              this._activeRequests--
              completedCount++
              chunk.status = 'done'
              chunk.progress = 100
              if (!this.uploadedChunks.includes(chunk.index)) {
                this.uploadedChunks.push(chunk.index)
              }
              // 更新总进度（合并分片预留5%）
              const uploadedRatio = options.mergeApi ? 0.95 : 1
              this.progress = Math.floor((completedCount / chunkTotal) * 100 * uploadedRatio)
              this._emitProgress(this.progress)
              next()
            })
            .catch((err) => {
              this._activeRequests--
              if (!this._paused && !this._canceled) {
                errorOccurred = true
                reject(err)
              } else {
                resolve()
              }
            })
        }
      }
      next()
    })
  }

  async _uploadSingleChunk(options, chunk, fileName, fileSize, chunkTotal) {
    let lastErr
    for (let attempt = 0; attempt <= options.retryCount; attempt++) {
      if (this._paused || this._canceled) return
      try {
        await this._doUploadChunk(options, chunk, fileName, fileSize, chunkTotal)
        return
      } catch (err) {
        lastErr = err
        chunk.status = 'error'
        if (attempt < options.retryCount) {
          await delay(options.retryDelay * (attempt + 1))
          chunk.status = 'uploading'
        }
      }
    }
    throw lastErr
  }

  _doUploadChunk(options, chunk, fileName, fileSize, chunkTotal) {
    return new Promise((resolve, reject) => {
      const formData = Object.assign({}, options.data, {
        [options.chunkIndexField]: chunk.index,
        [options.chunkTotalField]: chunkTotal,
        [options.fileHashField]: this.fileHash,
        [options.fileNameField]: fileName,
        [options.fileSizeField]: fileSize,
      })

      const task = uni.uploadFile({
        url: options.uploadApi,
        filePath: this._file.path,
        name: options.chunkField,
        header: options.headers,
        formData,
        success: (res) => {
          const statusCode = res.statusCode
          if (statusCode >= 200 && statusCode < 300) {
            resolve(res)
          } else {
            reject(new Error(`分片 ${chunk.index} 上传失败，状态码：${statusCode}`))
          }
        },
        fail: (err) => {
          reject(new Error(`分片 ${chunk.index} 上传网络错误：${JSON.stringify(err)}`))
        },
      })

      // 监听分片上传进度
      if (task && task.onProgressUpdate) {
        task.onProgressUpdate((progressEvent) => {
          chunk.progress = progressEvent.progress
        })
      }
    })
  }

  async _mergeChunks(options, fileName, fileSize, chunkTotal) {
    return new Promise((resolve, reject) => {
      uni.request({
        url: options.mergeApi,
        method: 'POST',
        header: Object.assign({ 'content-type': 'application/json' }, options.headers),
        data: Object.assign({}, options.data, {
          [options.fileHashField]: this.fileHash,
          [options.fileNameField]: fileName,
          [options.fileSizeField]: fileSize,
          [options.chunkTotalField]: chunkTotal,
        }),
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res.data)
          } else {
            reject(new Error(`合并分片失败，状态码：${res.statusCode}`))
          }
        },
        fail: (err) => reject(new Error(`合并请求失败：${JSON.stringify(err)}`)),
      })
    })
  }

  _emitProgress(value) {
    this._emit('progress', { progress: value, status: this.status })
  }

  _emitStatus() {
    this._emit('status', { status: this.status, progress: this.progress })
  }

  _emitSuccess(data) {
    this._emit('success', { data, progress: 100, status: this.status })
  }

  _emitError(err) {
    this._emit('error', { error: err, status: this.status })
  }

  _emit(event, payload) {
    if (this._listeners && typeof this._listeners[event] === 'function') {
      this._listeners[event](payload)
    }
  }
}

export default SliceUploader
