<template>
  <view class="info-card">
    <view v-for="(item, index) in items" :key="index">
      <view class="info-row">
        <text class="info-row-label">{{ item.label }}</text>
        <text class="info-row-val">{{ item.value }}</text>
      </view>
      <view v-if="index < items.length - 1" class="info-divider"></view>
    </view>
  </view>
</template>

<script setup>
defineProps({
  items: {
    type: Array,
    required: true,
    // 每项格式: { label: string, value: string }
  },
});
</script>

<style scoped>
.info-card {
  background-color: #ffffff;
  border-radius: 36rpx;
  padding: 32rpx;
  border: 2rpx solid #e2e8f0;
  margin-bottom: 24rpx;
  box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.04);
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16rpx 0;
}

.info-row-label {
  color: #64748b;
  font-size: 24rpx;
}

.info-row-val {
  color: #0f172a;
  font-size: 26rpx;
  font-weight: 600;
}

.info-divider {
  height: 2rpx;
  background-color: #f1f5f9;
  margin: 8rpx 0;
}
</style>
