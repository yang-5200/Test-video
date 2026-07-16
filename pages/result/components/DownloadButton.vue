<template>
  <view class="download-btn h-160" @tap="!loading && $emit('download')">
    <view class="download-icon-wrap size-88">
      <view v-if="loading" class="spin-sm" />
      <image
        v-else
        src="/static/images/result/download.png"
        mode="scaleToFill"
        class="size-44"
      />
    </view>
    <view class="download-info">
      <text class="download-title">{{
        loading ? "Downloading..." : "Download Full Report"
      }}</text>
      <text class="download-sub"
        >PDF · Detailed analysis with recommendations</text
      >
    </view>
    <view class="ml-auto">
      <image
        v-if="!loading"
        src="/static/images/result/download-right.png"
        mode="aspectFit"
        class="w-28 h-28"
      />
    </view>
  </view>
</template>

<script setup>
defineProps({
  loading: {
    type: Boolean,
    default: false,
  },
});
defineEmits(["download"]);
</script>

<style scoped>
.download-btn {
  display: flex;
  align-items: center;
  background-color: #0e7490;
  border-radius: 36rpx;
  padding: 28rpx 32rpx;
  margin-bottom: 24rpx;
  gap: 20rpx;
}

.download-icon-wrap {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  background-color: #22a6b3;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.download-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.download-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #ffffff;
}

.download-sub {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.7);
}

/* === 加载 spinner === */
.spin-sm {
  width: 32rpx;
  height: 32rpx;
  border: 4rpx solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spinSm 0.7s linear infinite;
}

@keyframes spinSm {
  to {
    transform: rotate(360deg);
  }
}
</style>
