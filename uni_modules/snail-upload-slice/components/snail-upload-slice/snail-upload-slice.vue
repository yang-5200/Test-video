<template>
  <view class="snail-upload-slice">
    <!-- 触发区域 -->
    <view class="snail-upload__trigger" @tap="handleTrigger">
      <!-- 自定义触发器插槽 -->
      <slot name="trigger">
        <view class="snail-upload__default-btn" :class="{ 'is-disabled': disabled || isUploading }">
          <text class="snail-upload__icon">+</text>
          <text class="snail-upload__btn-text">{{ btnText }}</text>
        </view>
      </slot>
    </view>

    <!-- 文件列表 -->
    <view v-if="showFileList && fileList.length > 0" class="snail-upload__list">
      <view
        v-for="(item, index) in fileList"
        :key="item.uid"
        class="snail-upload__item"
      >
        <!-- 文件信息 -->
        <view class="snail-upload__item-info">
          <!-- 文件图标/缩略图 -->
          <view class="snail-upload__item-thumb">
            <image
              v-if="isImage(item)"
              :src="item.path"
              class="snail-upload__thumb-img"
              mode="aspectFill"
            />
            <view v-else class="snail-upload__thumb-icon">
              <text class="snail-upload__file-icon">{{ getFileIcon(item) }}</text>
            </view>
          </view>

          <!-- 文件名和大小 -->
          <view class="snail-upload__item-meta">
            <text class="snail-upload__item-name" :title="item.name">{{ item.name }}</text>
            <text class="snail-upload__item-size">{{ formatSize(item.size) }}</text>
          </view>

          <!-- 操作按钮 -->
          <view class="snail-upload__item-actions">
            <!-- 暂停/继续 -->
            <view
              v-if="item.status === 'uploading'"
              class="snail-upload__action-btn action-pause"
              @tap.stop="handlePause(item)"
            >
              <text>暂停</text>
            </view>
            <view
              v-else-if="item.status === 'paused'"
              class="snail-upload__action-btn action-resume"
              @tap.stop="handleResume(item)"
            >
              <text>继续</text>
            </view>
            <!-- 重试 -->
            <view
              v-if="item.status === 'error'"
              class="snail-upload__action-btn action-retry"
              @tap.stop="handleRetry(item)"
            >
              <text>重试</text>
            </view>
            <!-- 删除 -->
            <view
              v-if="item.status !== 'uploading' || allowCancelUploading"
              class="snail-upload__action-btn action-delete"
              @tap.stop="handleDelete(item, index)"
            >
              <text>×</text>
            </view>
          </view>
        </view>

        <!-- 进度条 -->
        <view
          v-if="showProgress && ['uploading','paused','merging'].includes(item.status)"
          class="snail-upload__progress-wrap"
        >
          <view class="snail-upload__progress-bar">
            <view
              class="snail-upload__progress-inner"
              :class="`is-${item.status}`"
              :style="{ width: item.progress + '%' }"
            />
          </view>
          <text class="snail-upload__progress-text">{{ item.statusText }}</text>
        </view>

        <!-- 状态标签 -->
        <view v-if="item.status === 'success'" class="snail-upload__status-tag is-success">
          <text>✓ 上传成功</text>
        </view>
        <view v-else-if="item.status === 'error'" class="snail-upload__status-tag is-error">
          <text>✗ {{ item.errorMsg || '上传失败' }}</text>
        </view>
        <view v-else-if="item.status === 'checking'" class="snail-upload__status-tag is-checking">
          <text>⏳ 检测中...</text>
        </view>
      </view>
    </view>

    <!-- 空状态 / 提示 -->
    <view v-if="tip" class="snail-upload__tip">
      <text class="snail-upload__tip-text">{{ tip }}</text>
    </view>
  </view>
</template>

<script>
import { SliceUploader, UPLOAD_STATUS } from '../../js_sdk/upload-slice.js'

let uidCounter = 0

export default {
  name: 'snail-upload-slice',

  props: {
    // ========== API 配置 ==========
    /** 分片上传接口（必填） */
    uploadApi: {
      type: String,
      default: '',
    },
    /** 校验/断点续传接口（可选） */
    checkApi: {
      type: String,
      default: '',
    },
    /** 合并分片接口（可选，不传则不调用合并） */
    mergeApi: {
      type: String,
      default: '',
    },

    // ========== 上传配置 ==========
    /** 每片大小，单位 byte，默认 2MB */
    chunkSize: {
      type: Number,
      default: 2 * 1024 * 1024,
    },
    /** 并发上传数 */
    concurrency: {
      type: Number,
      default: 3,
    },
    /** 失败重试次数 */
    retryCount: {
      type: Number,
      default: 3,
    },
    /** 重试间隔(ms) */
    retryDelay: {
      type: Number,
      default: 1000,
    },
    /** 自定义请求头 */
    headers: {
      type: Object,
      default: () => ({}),
    },
    /** 附加 formData 参数 */
    data: {
      type: Object,
      default: () => ({}),
    },

    // ========== 字段名配置 ==========
    chunkField: { type: String, default: 'chunk' },
    chunkIndexField: { type: String, default: 'chunkIndex' },
    chunkTotalField: { type: String, default: 'chunkTotal' },
    fileHashField: { type: String, default: 'fileHash' },
    fileNameField: { type: String, default: 'fileName' },
    fileSizeField: { type: String, default: 'fileSize' },

    // ========== 文件选择配置 ==========
    /** 文件类型限制，image/video/all */
    accept: {
      type: String,
      default: 'all',
      validator: v => ['image', 'video', 'all'].includes(v),
    },
    /** 最大文件数量 */
    maxCount: {
      type: Number,
      default: 9,
    },
    /** 单文件最大 size（byte），0 不限制 */
    maxSize: {
      type: Number,
      default: 0,
    },
    /** 是否禁用 */
    disabled: {
      type: Boolean,
      default: false,
    },
    /** 是否自动上传（选择后立即上传） */
    autoUpload: {
      type: Boolean,
      default: true,
    },
    /** 是否允许取消上传中的文件 */
    allowCancelUploading: {
      type: Boolean,
      default: true,
    },

    // ========== UI 配置 ==========
    /** 按钮文字 */
    btnText: {
      type: String,
      default: '选择文件',
    },
    /** 是否显示文件列表 */
    showFileList: {
      type: Boolean,
      default: true,
    },
    /** 是否显示进度条 */
    showProgress: {
      type: Boolean,
      default: true,
    },
    /** 底部提示文字 */
    tip: {
      type: String,
      default: '',
    },
    /** 外部传入的已有文件列表（v-model / :value） */
    value: {
      type: Array,
      default: () => [],
    },
  },

  data() {
    return {
      fileList: [],
    }
  },

  computed: {
    isUploading() {
      return this.fileList.some(f => f.status === UPLOAD_STATUS.UPLOADING)
    },
  },

  watch: {
    value: {
      immediate: true,
      handler(val) {
        if (val && val.length) {
          // 外部传入的已完成文件（回显）
          const existIds = this.fileList.map(f => f.uid)
          val.forEach(item => {
            if (!existIds.includes(item.uid || item.url)) {
              this.fileList.push({
                uid: item.uid || item.url || (++uidCounter),
                name: item.name || item.url || '未知文件',
                size: item.size || 0,
                path: item.url || item.path || '',
                status: 'success',
                progress: 100,
                statusText: '上传成功',
                response: item,
              })
            }
          })
        }
      },
    },
  },

  methods: {
    // ==================== 文件选择 ====================
    handleTrigger() {
      if (this.disabled || (this.isUploading && !this.allowCancelUploading)) return
      if (this.fileList.filter(f => f.status !== 'canceled').length >= this.maxCount) {
        this.$emit('exceed', { maxCount: this.maxCount })
        uni.showToast({ title: `最多上传 ${this.maxCount} 个文件`, icon: 'none' })
        return
      }
      this._chooseFile()
    },

    _chooseFile() {
      const remaining = this.maxCount - this.fileList.filter(f => f.status !== 'canceled').length
      if (this.accept === 'image') {
        uni.chooseImage({
          count: remaining,
          success: (res) => this._handleChooseSuccess(res.tempFiles || res.tempFilePaths.map(p => ({ path: p }))),
          fail: (err) => this.$emit('choose-error', err),
        })
      } else if (this.accept === 'video') {
        uni.chooseVideo({
          success: (res) => this._handleChooseSuccess([{ path: res.tempFilePath, size: res.size, name: res.tempFilePath.split('/').pop() }]),
          fail: (err) => this.$emit('choose-error', err),
        })
      } else {
        // #ifdef H5
        uni.chooseFile({
          count: remaining,
          success: (res) => this._handleChooseSuccess(res.tempFiles),
          fail: (err) => this.$emit('choose-error', err),
        })
        // #endif
        // #ifndef H5
        uni.chooseMessageFile({
          count: remaining,
          type: 'all',
          success: (res) => this._handleChooseSuccess(res.tempFiles),
          fail: () => {
            // 降级到 chooseImage
            uni.chooseImage({
              count: remaining,
              success: (r) => this._handleChooseSuccess(r.tempFiles || r.tempFilePaths.map(p => ({ path: p }))),
              fail: (err) => this.$emit('choose-error', err),
            })
          },
        })
        // #endif
      }
    },

    _handleChooseSuccess(files) {
      if (!files || !files.length) return
      const addedFiles = []
      files.forEach(file => {
        // 大小校验
        if (this.maxSize > 0 && file.size > this.maxSize) {
          uni.showToast({ title: `${file.name || '文件'} 超过大小限制 ${this.formatSize(this.maxSize)}`, icon: 'none' })
          this.$emit('size-exceed', file)
          return
        }
        const fileItem = {
          uid: ++uidCounter,
          name: file.name || file.path.split('/').pop(),
          size: file.size || 0,
          path: file.path || file.tempFilePath || '',
          status: UPLOAD_STATUS.PENDING,
          progress: 0,
          statusText: '等待上传',
          errorMsg: '',
          response: null,
          _uploader: null,
          _rawFile: file,
        }
        this.fileList.push(fileItem)
        addedFiles.push(fileItem)
      })

      this.$emit('choose', addedFiles)

      if (this.autoUpload && addedFiles.length) {
        addedFiles.forEach(item => this._startUpload(item))
      }
    },

    // ==================== 上传控制 ====================
    _startUpload(item) {
      if (!this.uploadApi) {
        console.error('[snail-upload-slice] uploadApi 未配置')
        return
      }

      const uploader = new SliceUploader({
        uploadApi: this.uploadApi,
        checkApi: this.checkApi,
        mergeApi: this.mergeApi,
        chunkSize: this.chunkSize,
        concurrency: this.concurrency,
        retryCount: this.retryCount,
        retryDelay: this.retryDelay,
        headers: this.headers,
        data: this.data,
        chunkField: this.chunkField,
        chunkIndexField: this.chunkIndexField,
        chunkTotalField: this.chunkTotalField,
        fileHashField: this.fileHashField,
        fileNameField: this.fileNameField,
        fileSizeField: this.fileSizeField,
      })

      item._uploader = uploader

      uploader
        .on('progress', ({ progress, status }) => {
          item.progress = progress
          item.statusText = `上传中 ${progress}%`
          this.$emit('progress', { file: item, progress, status })
          // 强制刷新列表
          this.fileList = [...this.fileList]
        })
        .on('status', ({ status }) => {
          item.status = status
          if (status === UPLOAD_STATUS.CHECKING) item.statusText = '校验中...'
          if (status === UPLOAD_STATUS.MERGING) item.statusText = '合并中...'
          if (status === UPLOAD_STATUS.PAUSED) item.statusText = `已暂停 ${item.progress}%`
          this.$emit('status-change', { file: item, status })
          this.fileList = [...this.fileList]
        })
        .on('success', ({ data }) => {
          item.status = UPLOAD_STATUS.SUCCESS
          item.progress = 100
          item.statusText = '上传成功'
          item.response = data
          this.$emit('success', { file: item, response: data })
          this._emitChange()
          this.fileList = [...this.fileList]
        })
        .on('error', ({ error }) => {
          item.status = UPLOAD_STATUS.ERROR
          item.errorMsg = error.message || '上传失败'
          item.statusText = '上传失败'
          this.$emit('error', { file: item, error })
          this.fileList = [...this.fileList]
        })

      item.status = UPLOAD_STATUS.UPLOADING
      item.statusText = '准备上传...'

      uploader.start(item._rawFile).catch(() => {})
    },

    /** 手动触发上传（autoUpload=false 时使用） */
    submit() {
      const pendingList = this.fileList.filter(f => f.status === UPLOAD_STATUS.PENDING)
      if (!pendingList.length) {
        uni.showToast({ title: '没有待上传的文件', icon: 'none' })
        return
      }
      pendingList.forEach(item => this._startUpload(item))
    },

    handlePause(item) {
      if (item._uploader) {
        item._uploader.pause()
        item.status = UPLOAD_STATUS.PAUSED
        item.statusText = `已暂停 ${item.progress}%`
        this.fileList = [...this.fileList]
        this.$emit('pause', { file: item })
      }
    },

    handleResume(item) {
      if (item._uploader) {
        item._uploader.resume().catch(() => {})
        item.statusText = `上传中 ${item.progress}%`
        this.fileList = [...this.fileList]
        this.$emit('resume', { file: item })
      }
    },

    handleRetry(item) {
      item.status = UPLOAD_STATUS.PENDING
      item.progress = 0
      item.errorMsg = ''
      item.statusText = '等待上传'
      this.fileList = [...this.fileList]
      this._startUpload(item)
      this.$emit('retry', { file: item })
    },

    handleDelete(item, index) {
      if (item._uploader && item.status === UPLOAD_STATUS.UPLOADING) {
        item._uploader.cancel()
      }
      this.fileList.splice(index, 1)
      this.$emit('remove', { file: item, index })
      this._emitChange()
    },

    // ==================== 工具方法 ====================
    _emitChange() {
      const successList = this.fileList
        .filter(f => f.status === 'success')
        .map(f => ({ uid: f.uid, name: f.name, size: f.size, url: f.path, response: f.response }))
      this.$emit('change', successList)
      this.$emit('input', successList)
    },

    isImage(item) {
      const ext = (item.name || '').split('.').pop().toLowerCase()
      return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext)
    },

    getFileIcon(item) {
      const ext = (item.name || '').split('.').pop().toLowerCase()
      const iconMap = {
        pdf: '📄', doc: '📝', docx: '📝', xls: '📊', xlsx: '📊',
        ppt: '📋', pptx: '📋', zip: '🗜️', rar: '🗜️', mp4: '🎬',
        mp3: '🎵', txt: '📃',
      }
      return iconMap[ext] || '📁'
    },

    formatSize(bytes) {
      if (!bytes) return '0 B'
      const units = ['B', 'KB', 'MB', 'GB', 'TB']
      let i = 0
      let size = bytes
      while (size >= 1024 && i < units.length - 1) {
        size /= 1024
        i++
      }
      return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
    },

    /** 对外暴露：获取文件列表 */
    getFileList() {
      return this.fileList
    },

    /** 对外暴露：清空列表 */
    clearFiles() {
      this.fileList.forEach(item => {
        if (item._uploader) item._uploader.cancel()
      })
      this.fileList = []
      this._emitChange()
    },
  },
}
</script>

<style scoped>
.snail-upload-slice {
  width: 100%;
}

/* ========== 触发按钮 ========== */
.snail-upload__trigger {
  display: inline-block;
}

.snail-upload__default-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 160rpx;
  height: 160rpx;
  border: 2rpx dashed #d9d9d9;
  border-radius: 8rpx;
  background: #fafafa;
  color: #999;
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s;
}
.snail-upload__default-btn:active {
  border-color: #1890ff;
  color: #1890ff;
}
.snail-upload__default-btn.is-disabled {
  opacity: 0.5;
  pointer-events: none;
}
.snail-upload__icon {
  font-size: 48rpx;
  line-height: 1;
  margin-bottom: 8rpx;
}
.snail-upload__btn-text {
  font-size: 24rpx;
}

/* ========== 文件列表 ========== */
.snail-upload__list {
  margin-top: 16rpx;
}

.snail-upload__item {
  background: #fff;
  border: 1rpx solid #e8e8e8;
  border-radius: 8rpx;
  padding: 16rpx 20rpx;
  margin-bottom: 12rpx;
}

.snail-upload__item-info {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

/* 缩略图 */
.snail-upload__item-thumb {
  flex-shrink: 0;
  width: 80rpx;
  height: 80rpx;
  border-radius: 6rpx;
  overflow: hidden;
  background: #f5f5f5;
}

.snail-upload__thumb-img {
  width: 100%;
  height: 100%;
}

.snail-upload__thumb-icon {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.snail-upload__file-icon {
  font-size: 40rpx;
}

/* 文件信息 */
.snail-upload__item-meta {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.snail-upload__item-name {
  font-size: 26rpx;
  color: #333;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.snail-upload__item-size {
  font-size: 22rpx;
  color: #999;
}

/* 操作按钮 */
.snail-upload__item-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.snail-upload__action-btn {
  padding: 6rpx 16rpx;
  border-radius: 4rpx;
  font-size: 22rpx;
  cursor: pointer;
}
.snail-upload__action-btn.action-pause {
  background: #fff7e6;
  color: #fa8c16;
  border: 1rpx solid #ffd591;
}
.snail-upload__action-btn.action-resume {
  background: #e6f7ff;
  color: #1890ff;
  border: 1rpx solid #91d5ff;
}
.snail-upload__action-btn.action-retry {
  background: #fff1f0;
  color: #f5222d;
  border: 1rpx solid #ffa39e;
}
.snail-upload__action-btn.action-delete {
  background: #f5f5f5;
  color: #999;
  border: 1rpx solid #d9d9d9;
  font-size: 28rpx;
  padding: 4rpx 14rpx;
}

/* ========== 进度条 ========== */
.snail-upload__progress-wrap {
  margin-top: 12rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.snail-upload__progress-bar {
  flex: 1;
  height: 8rpx;
  border-radius: 4rpx;
  background: #f0f0f0;
  overflow: hidden;
}

.snail-upload__progress-inner {
  height: 100%;
  border-radius: 4rpx;
  transition: width 0.3s ease;
}
.snail-upload__progress-inner.is-uploading {
  background: linear-gradient(90deg, #1890ff, #40a9ff);
}
.snail-upload__progress-inner.is-paused {
  background: #fa8c16;
}
.snail-upload__progress-inner.is-merging {
  background: #52c41a;
  animation: merging-pulse 1s ease-in-out infinite;
}

@keyframes merging-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

.snail-upload__progress-text {
  font-size: 22rpx;
  color: #666;
  flex-shrink: 0;
  min-width: 120rpx;
}

/* ========== 状态标签 ========== */
.snail-upload__status-tag {
  margin-top: 8rpx;
  display: inline-flex;
  align-items: center;
  font-size: 22rpx;
  padding: 2rpx 12rpx;
  border-radius: 4rpx;
}
.snail-upload__status-tag.is-success {
  background: #f6ffed;
  color: #52c41a;
  border: 1rpx solid #b7eb8f;
}
.snail-upload__status-tag.is-error {
  background: #fff1f0;
  color: #f5222d;
  border: 1rpx solid #ffa39e;
}
.snail-upload__status-tag.is-checking {
  background: #e6f7ff;
  color: #1890ff;
  border: 1rpx solid #91d5ff;
}

/* ========== 提示文字 ========== */
.snail-upload__tip {
  margin-top: 12rpx;
}

.snail-upload__tip-text {
  font-size: 22rpx;
  color: #999;
  line-height: 1.5;
}
</style>
