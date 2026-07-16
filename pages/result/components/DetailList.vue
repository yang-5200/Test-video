<template>
  <view>
    <view class="detail-title">
      <text>Analysis Details</text>
    </view>
    <view class="info-card">
      <view v-for="(d, i) in details" :key="i" class="detail-item">
        <view class="detail-num">
          <text class="detail-num-text">{{ i + 1 }}</text>
        </view>
        <text class="detail-text">{{ d }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
defineProps({
  details: {
    type: Array,
    required: true,
    // 每项格式: string
  },
});
</script>

<style scoped>
.detail-title {
  color: #0891b2;
  font-size: 28rpx;
  font-weight: 700;
  margin-bottom: 24rpx;
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.info-card {
  background-color: #ffffff;
  border-radius: 36rpx;
  padding: 32rpx;
  border: 2rpx solid #e2e8f0;
  margin-bottom: 24rpx;
  box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.04);
}

.detail-item {
  display: flex;
  gap: 20rpx;
  align-items: flex-start;
  margin-bottom: 20rpx;
}

.detail-item:last-child {
  margin-bottom: 0;
}

.detail-num {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background-color: #ecfeff;
  border: 3rpx solid #0891b2;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 4rpx;
}

.detail-num-text {
  font-size: 20rpx;
  font-weight: 700;
  color: #0891b2;
}

.detail-text {
  color: #334155;
  font-size: 26rpx;
  line-height: 1.6;
  flex: 1;
}
</style>
