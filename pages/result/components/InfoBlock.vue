<template>
  <view class="info-block" :class="`ib-${variant}`">
    <text class="ib-title" :class="`ib-title-${variant}`">{{ title }}</text>
    <text class="ib-text" :class="`ib-text-${variant}`">{{ content }}</text>
  </view>
</template>

<script setup>
defineProps({
  variant: {
    type: String,
    default: "default",
    // 'recommend' | 'note' | 'disclaimer' | 'default'
  },
  title: { type: String, required: true },
  content: { type: String, required: true },
});
</script>

<style scoped>
.info-block {
  border-radius: 36rpx;
  padding: 32rpx;
  margin-bottom: 24rpx;
}

.ib-title {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  margin-bottom: 16rpx;
}

.ib-text {
  font-size: 26rpx;
  line-height: 1.7;
}

/* === Recommend: 浅蓝底 === */
.ib-recommend {
  background-color: #ecfeff;
  border: 3rpx solid #7dd3fc;
}

.ib-title-recommend {
  color: #0369a1;
}

.ib-text-recommend {
  color: #0c4a6e;
}

/* === Note: 白底红边（阳性）/ 白底蓝边（阴性） === */
.ib-note {
  background-color: #ffffff;
  border: 3rpx solid #fca5a5;
  box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.04);
}

.ib-title-note {
  color: #dc2626;
}

.ib-text-note {
  color: #7f1d1d;
}

/* === Disclaimer: 浅黄底 === */
.ib-disclaimer {
  background-color: #fffbeb;
  border: 2rpx solid #fde68a;
}

.ib-title-disclaimer {
  color: #92400e;
  font-size: 24rpx;
}

.ib-text-disclaimer {
  color: #b45309;
  font-size: 22rpx;
  line-height: 1.65;
}

/* === Default: 白底蓝边（阴性 Note 用） === */
.ib-default {
  background-color: #ffffff;
  border: 3rpx solid #bae6fd;
  box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.04);
}

.ib-title-default {
  color: #0369a1;
}

.ib-text-default {
  color: #0c4a6e;
}
</style>
