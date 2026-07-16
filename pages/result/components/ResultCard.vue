<template>
  <view class="main-result" :class="isPositive ? 'mr-pos' : 'mr-neg'">
    <view class="mr-deco"></view>
    <view class="mr-top">
      <view class="result-icon" :class="isPositive ? 'ri-pos' : 'ri-neg'">
        <image :src="isPositive ? '/static/images/result/error.png' : '/static/images/result/svg-017.png'"
          class="icon-img" mode="aspectFit" />
      </view>
      <text class="result-label">{{
        isPositive ? "PREDICTION ALERT" : "PREDICTION RESULT"
        }}</text>
      <text v-if="mainText" class="result-yn">{{ mainText }}</text>
      <text v-if="desc" class="result-desc">{{ desc }}</text>
    </view>
  </view>
</template>

<script setup>
defineProps({
  isPositive: { type: Boolean, required: true },
  mainText: { type: String, default: "" },
  desc: { type: String, default: "" },
});
</script>

<style scoped>
.main-result {
  border-radius: 48rpx;
  padding: 52rpx 44rpx;
  position: relative;
  overflow: hidden;
  margin-bottom: 32rpx;
  text-align: center;
}

.mr-pos {
  background: linear-gradient(135deg, #fef2f2, #ffe4e6);
  border: 4rpx solid #fecaca;
}

.mr-neg {
  background: linear-gradient(135deg, #f0fdf4, #dcfce7);
  border: 4rpx solid #bbf7d0;
}

.mr-deco {
  position: absolute;
  top: -100rpx;
  right: -100rpx;
  width: 280rpx;
  height: 280rpx;
  border-radius: 50%;
  opacity: 0.12;
}

.mr-pos .mr-deco {
  background-color: #ef4444;
}

.mr-neg .mr-deco {
  background-color: #22c55e;
}

.mr-top {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  position: relative;
  z-index: 1;
}

.result-icon {
  width: 128rpx;
  height: 128rpx;
  border-radius: 40rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 12rpx 32rpx rgba(0, 0, 0, 0.1);
}

.ri-pos {
  background-color: #ef4444;
}

.ri-neg {
  background-color: #059669;
}

.icon-img {
  width: 64rpx;
  height: 64rpx;
}

.result-label {
  font-size: 24rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  text-transform: uppercase;
}

.mr-pos .result-label {
  color: #ef4444;
}

.mr-neg .result-label {
  color: #059669;
}

.result-yn {
  font-size: 44rpx;
  font-weight: 800;
  line-height: 1.25;
  max-width: 100%;
}

.mr-pos .result-yn {
  color: #b91c1c;
}

.mr-neg .result-yn {
  color: #166534;
}

.result-desc {
  font-size: 26rpx;
  line-height: 1.55;
  max-width: 560rpx;
}

.mr-pos .result-desc {
  color: #991b1b;
}

.mr-neg .result-desc {
  color: #14532d;
}
</style>
