<template>
  <view class="demo-page">
    <view class="demo-header">
      <text class="demo-title">snail-upload-slice 演示</text>
      <text class="demo-desc">文件分片上传 · 断点续传 · 进度展示</text>
    </view>

    <!-- ===== 服务器地址配置 ===== -->
    <view class="demo-card">
      <view class="demo-card__title">服务器配置</view>
      <view class="demo-config-row">
        <text class="demo-config-label">服务器 IP</text>
        <input
          class="demo-config-input"
          v-model="serverHost"
          placeholder="如:192.168.1.100:3000"
          @blur="updateConfig"
        />
      </view>
      <view class="demo-config-tips">
        <text class="demo-config-tip-text">本机 H5 调试填 localhost:3000</text>
        <text class="demo-config-tip-text">真机/模拟器填电脑局域网 IP:3000</text>
      </view>
    </view>

    <!-- ===== 示例1:基础自动上传 ===== -->
    <view class="demo-card">
      <view class="demo-card__title">基础用法(自动上传)</view>
      <snail-upload-slice
        :upload-api="config.uploadApi"
        :check-api="config.checkApi"
        :merge-api="config.mergeApi"
        :chunk-size="config.chunkSize"
        :concurrency="3"
        :retry-count="3"
        accept="all"
        :max-count="5"
        :max-size="100 * 1024 * 1024"
        btn-text="选择文件"
        tip="支持任意格式,单文件不超过100MB"
        :auto-upload="true"
        :show-progress="true"
        :show-file-list="true"
        @success="onSuccess"
        @error="onError"
        @progress="onProgress"
      />
    </view>

    <!-- ===== 示例2:仅图片,手动上传 ===== -->
    <view class="demo-card">
      <view class="demo-card__title">图片上传(手动触发)</view>
      <snail-upload-slice
        ref="imageUploader"
        :upload-api="config.uploadApi"
        :merge-api="config.mergeApi"
        :chunk-size="1 * 1024 * 1024"
        accept="image"
        :max-count="3"
        :auto-upload="false"
        :show-progress="true"
        tip="最多3张图片,选择后点击【开始上传】"
        @choose="onChoose"
        @success="onSuccess"
        @error="onError"
      />
      <button class="demo-btn" @tap="submitImageUpload">开始上传</button>
    </view>

    <!-- ===== 示例3:自定义触发器插槽 ===== -->
    <view class="demo-card">
      <view class="demo-card__title">自定义触发器</view>
      <snail-upload-slice
        :upload-api="config.uploadApi"
        :merge-api="config.mergeApi"
        accept="all"
        :max-count="1"
        :auto-upload="true"
        @success="onSuccess"
      >
        <template #trigger>
          <view class="custom-trigger">
            <text class="custom-trigger__icon">☁️</text>
            <text class="custom-trigger__text">点击上传到云端</text>
          </view>
        </template>
      </snail-upload-slice>
    </view>

    <!-- ===== 事件日志 ===== -->
    <view class="demo-card">
      <view class="demo-card__title">事件日志</view>
      <scroll-view class="demo-log-scroll" scroll-y>
        <view v-for="(log, i) in logs" :key="i" class="demo-log-item" :class="`log-${log.type}`">
          <text class="demo-log-time">{{ log.time }}</text>
          <text class="demo-log-msg">{{ log.msg }}</text>
        </view>
        <view v-if="!logs.length" class="demo-log-empty">
          <text>暂无日志</text>
        </view>
      </scroll-view>
      <button class="demo-btn demo-btn--plain" @tap="clearLogs">清空日志</button>
    </view>
  </view>
</template>

<script>
import SnailUploadSlice from '../../components/snail-upload-slice/snail-upload-slice.vue'

export default {
  components: {
    SnailUploadSlice
  },
  data() {
    return {
      serverHost: 'localhost:3000',
      config: {
        uploadApi: 'http://localhost:3000/api/upload/chunk',
        checkApi: 'http://localhost:3000/api/upload/check',
        mergeApi: 'http://localhost:3000/api/upload/merge',
        chunkSize: 2 * 1024 * 1024,
      },
      logs: [],
    }
  },

  methods: {
    updateConfig() {
      const host = this.serverHost.trim() || 'localhost:3000'
      const base = `http://${host}`
      this.config.checkApi = `${base}/api/upload/check`
      this.config.uploadApi = `${base}/api/upload/chunk`
      this.config.mergeApi = `${base}/api/upload/merge`
    },

    onSuccess({ file, response }) {
      this.addLog('success', `上传成功:${file.name}`)
    },
    onError({ file, error }) {
      this.addLog('error', `上传失败:${file.name} - ${error.message}`)
    },
    onProgress({ file, progress }) {
      this.addLog('info', `进度:${file.name} - ${progress}%`)
    },
    onChoose(files) {
      this.addLog('info', `已选择 ${files.length} 个文件`)
    },

    submitImageUpload() {
      this.$refs.imageUploader.submit()
    },

    addLog(type, msg) {
      const now = new Date()
      const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
      this.logs.unshift({ type, time, msg })
      if (this.logs.length > 50) this.logs.pop()
    },

    clearLogs() {
      this.logs = []
    },
  },
}
</script>

<style scoped>
.demo-page {
  padding: 32rpx;
  background: #f5f6fa;
  min-height: 100vh;
}

.demo-header {
  text-align: center;
  padding: 40rpx 0 32rpx;
}
.demo-title {
  font-size: 40rpx;
  font-weight: bold;
  color: #333;
  display: block;
  margin-bottom: 12rpx;
}
.demo-desc {
  font-size: 26rpx;
  color: #999;
}

.demo-card {
  background: #fff;
  border-radius: 16rpx;
  padding: 32rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.06);
}
.demo-card__title {
  font-size: 30rpx;
  font-weight: 600;
  color: #333;
  margin-bottom: 24rpx;
  padding-bottom: 16rpx;
  border-bottom: 1rpx solid #f0f0f0;
}

.custom-trigger {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32rpx 48rpx;
  background: linear-gradient(135deg, #667eea, #764ba2);
  border-radius: 12rpx;
  color: #fff;
}
.custom-trigger__icon { font-size: 48rpx; margin-bottom: 8rpx; }
.custom-trigger__text { font-size: 28rpx; }

.demo-btn {
  font-size: 26rpx;
  padding: 0 24rpx;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 8rpx;
  margin-top: 16rpx;
  background: #1890ff;
  color: #fff;
  border: none;
}
.demo-btn--plain {
  background: #fff;
  color: #666;
  border: 1rpx solid #d9d9d9;
}

.demo-log-scroll {
  max-height: 400rpx;
  margin-bottom: 16rpx;
}

.demo-log-item {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
  padding: 10rpx 0;
  border-bottom: 1rpx solid #f5f5f5;
  font-size: 22rpx;
}
.demo-log-item.log-success { color: #52c41a; }
.demo-log-item.log-error { color: #f5222d; }
.demo-log-item.log-warn { color: #fa8c16; }
.demo-log-item.log-info { color: #555; }

.demo-log-time {
  color: #999;
  flex-shrink: 0;
  min-width: 120rpx;
}

.demo-log-empty {
  text-align: center;
  padding: 40rpx;
  color: #ccc;
  font-size: 26rpx;
}

.demo-config-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 16rpx;
}

.demo-config-label {
  font-size: 26rpx;
  color: #555;
  flex-shrink: 0;
  width: 120rpx;
}

.demo-config-input {
  flex: 1;
  height: 64rpx;
  border: 1rpx solid #d9d9d9;
  border-radius: 8rpx;
  padding: 0 16rpx;
  font-size: 26rpx;
  color: #333;
  background: #fafafa;
}

.demo-config-tips {
  margin-bottom: 12rpx;
}

.demo-config-tip-text {
  display: block;
  font-size: 22rpx;
  color: #fa8c16;
  line-height: 1.8;
}
</style>
