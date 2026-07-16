<template>
  <view class="failed-page">
    <!-- 顶部标题栏 -->
    <view class="nav-bar">
      <text class="nav-title">Analysis Failed</text>
      <text class="nav-subtitle">Unable to complete the analysis</text>
    </view>

    <!-- 可滚动内容区 -->
    <scroll-view class="failed-scroll" scroll-y>
      <view class="failed-body">
        <!-- 错误图标 -->
        <view class="error-icon-wrap">
          <image
            src="/static/images/result/warn.png"
            mode="scaleToFill"
            class="size-160"
          />
        </view>

        <!-- 标题 -->
        <text class="failed-title">Analysis Failed</text>

        <!-- 描述 -->
        <text class="failed-desc">
          {{  "We were unable to complete the analysis due to a network error or server issue. Please check your connection and try again." }}
        </text>

        <!-- 排查建议 -->
        <view class="tips-card">
          <text class="tips-title">Troubleshooting Tips:</text>
          <view class="tips-list">
            <view class="tips-item" v-for="(tip, i) in tips" :key="i">
              <view class="tips-dot" />
              <text class="tips-text">{{ tip }}</text>
            </view>
          </view>
        </view>
      </view>
    </scroll-view>

    <!-- 底部按钮区 -->
    <cu-page-footer :isFixed="true" background="#ffffff" safeAreaInsetBottom>
      <view class="failed-footer">
        <button class="btn-reupload" @tap="handleReupload">
          <view
            ><image
              src="/static/images/result/cyclical.png"
              mode="scaleToFill"
              class="size-28"
            />
          </view>
          <view class="text-28">Re-upload & Analyze</view>
        </button>
        <button class="btn-home" @tap="handleGoHome">Back to Home</button>
      </view>
    </cu-page-footer>
  </view>
</template>

<script setup>
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { toPath } from "@/common/utils/util.js";

const failReason = ref("");

const tips = [
  "Check your internet connection",
  "Ensure the video file is not corrupted",
  "Try uploading a shorter video (5-60 seconds)",
  "Contact support if the problem persists",
];

onLoad((options) => {
  failReason.value = options?.failReason || "";
});

function handleReupload() {
  toPath({ path: "/pages/home/index", type: "reLaunch" });
}

function handleGoHome() {
  toPath({ path: "/pages/home/index", type: "reLaunch" });
}
</script>

<style scoped>
/* === 页面容器 === */
.failed-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: #f0fdff;
}

/* === 顶部标题栏 === */
.nav-bar {
  padding: 48rpx 32rpx 24rpx;
  background-color: #ffffff;
}

.nav-title {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #164e63;
}

.nav-subtitle {
  display: block;
  font-size: 24rpx;
  color: #64748b;
  margin-top: 4rpx;
}

/* === 可滚动区域 === */
.failed-scroll {
  flex: 1;
  min-height: 0;
}

.failed-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48rpx 32rpx 32rpx;
}

/* === 错误图标 === */
.error-icon-wrap {
  margin-bottom: 32rpx;
}

.error-icon-bg {
  width: 160rpx;
  height: 160rpx;
  border-radius: 50%;
  background-color: #ffe4e6;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
}

.error-exclaim-line {
  width: 8rpx;
  height: 56rpx;
  border-radius: 4rpx;
  background-color: #e11d48;
}

.error-exclaim-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background-color: #e11d48;
}

/* === 标题与描述 === */
.failed-title {
  font-size: 40rpx;
  font-weight: 700;
  color: #164e63;
  text-align: center;
  margin-bottom: 16rpx;
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 0 32rpx;
}

.failed-desc {
  font-size: 26rpx;
  color: #64748b;
  text-align: center;
  line-height: 1.6;
  padding: 0 16rpx;
  margin-bottom: 40rpx;
  /* 关键修复：给宽度约束，避免 <text> 在 flex 居中容器里单行溢出被左右裁切；
     左右内边距与下方 tips-card(28rpx 32rpx) 对齐，使文字宽度与卡片一致 */
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 0 32rpx;
  word-break: break-word;
  overflow-wrap: break-word;
}

/* === 排查建议卡片 === */
.tips-card {
  width: 100%;
  background-color: #fffbeb;
  border: 2rpx solid #fde68a;
  border-radius: 24rpx;
  padding: 28rpx 32rpx;
}

.tips-title {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: #92400e;
  margin-bottom: 16rpx;
}

.tips-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.tips-item {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
}

.tips-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background-color: #92400e;
  margin-top: 10rpx;
  flex-shrink: 0;
}

.tips-text {
  font-size: 24rpx;
  color: #92400e;
  line-height: 1.5;
}

/* === 底部按钮区 === */
.failed-footer {
  padding: 24rpx 28rpx 56rpx;
  background-color: transparent;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.btn-reupload {
  width: 100%;
  padding: 28rpx;
  border-radius: 28rpx;
  border: 3rpx solid #bae6fd;
  background-color: transparent;
  color: #0891b2;
  font-size: 28rpx;
  font-weight: 500;
  text-align: center;
  line-height: 1.2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
}

.btn-home {
  width: 100%;
  padding: 28rpx;
  border-radius: 28rpx;
  border: none;
  background-color: #0891b2;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 600;
  text-align: center;
  line-height: 1.2;
}

.btn-reupload::after,
.btn-home::after {
  border: none;
}

.refresh-icon {
  width: 32rpx;
  height: 32rpx;
  border: 4rpx solid #0891b2;
  border-right-color: transparent;
  border-radius: 50%;
  position: relative;
}

.refresh-icon::after {
  content: "";
  position: absolute;
  top: -2rpx;
  right: -6rpx;
  width: 0;
  height: 0;
  border-left: 8rpx solid #0891b2;
  border-top: 6rpx solid transparent;
  border-bottom: 6rpx solid transparent;
}
</style>
