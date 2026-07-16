<template>
  <cu-page-footer
    :is-fixed="true"
    :placeholder="true"
    :safe-area-inset-bottom="true"
  >
    <view class="result-footer">
      <button class="btn-reupload" @tap="$emit('newAnalysis')">
        <image
          src="/static/images/result/cyclical.png"
          mode="scaleToFill"
          class="size-28"
        />
        <text>Re-upload & Analyze</text>
      </button>
      <button class="btn-back-home" @tap="$emit('goHome')">Back to Home</button>
    </view>
  </cu-page-footer>
</template>

<script setup>
defineEmits(["goHome", "newAnalysis"]);
</script>

<style scoped>
.result-footer {
  height: 280rpx;
  padding: 24rpx 28rpx;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16rpx;
}

.btn-reupload {
  width: 100%;
  height: 90rpx;
  line-height: 90rpx;
  border-radius: 28rpx;
  border: 3rpx solid #bae6fd;
  background-color: transparent;
  color: #0891b2;
  font-size: 28rpx;
  font-weight: 500;
  text-align: center;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  padding: 0;
}

.btn-reupload-icon {
  font-size: 32rpx;
}

.btn-back-home {
  width: 100%;
  height: 90rpx;
  line-height: 90rpx;
  border-radius: 28rpx;
  border: none;
  background-color: #0891b2;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 600;
  text-align: center;
  padding: 0;
}
</style>
