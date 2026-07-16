<template>
  <view class="result-page">
    <!-- 顶部导航栏 -->
    <cu-nav-bar align-mode="left" :is-back="true" background="#ffffff" color="#164e63">
      <template #center>
        <view class="nav-left ml-32">
          <text class="nav-left-title">Analysis Results</text>
          <text v-if="resultData.finishAnalysisTime" class="nav-left-sub">{{
            formatTimeMinute(resultData.finishAnalysisTime)
          }}</text>
        </view>
      </template>
      <template #right>
        <view class="share-btn mr-32 h-60" @tap="handleShare">
          <image src="/static/images/result/share.png" class="share-icon size-32" />
          <text class="share-text">Share</text>
        </view>
      </template>
    </cu-nav-bar>

    <!-- 加载状态 -->
    <view v-if="loading" class="flex-1 flex items-center justify-center">
      <view class="spin-sm" />
      <text class="ml-20 text-28 text-[#64748b]">Loading results...</text>
    </view>

    <!-- 可滚动内容区 -->
    <scroll-view v-else class="result-scroll mb-20" scroll-y>
      <view class="result-body">
        <!-- 1. 预测结果卡片 -->
        <ResultCard :is-positive="isPositive" :main-text="resultData.mainText" :desc="resultData.desc" />

        <!-- 2. 分类信息卡片 -->
        <InfoCard v-if="infoItems.length" :items="infoItems" />

        <!-- 3. 建议 -->
        <InfoBlock v-if="resultData.recommendation" variant="recommend" :title="recommendTitle"
          :content="resultData.recommendation" />

        <!-- 4. 注意事项 -->
        <InfoBlock v-if="resultData.note" :variant="isPositive ? 'note' : 'default'" :title="noteTitle"
          :content="resultData.note" />

        <!-- 5. 免责声明 -->
        <InfoBlock v-if="resultData.disclaimer" variant="disclaimer" :title="disclaimerTitle"
          :content="resultData.disclaimer" />

        <!-- 6. 报告编号 -->
        <text v-if="resultData.reportNo" class="report-id">Report ID: {{ resultData.reportNo }}</text>

        <!-- 7. 下载完整报告 -->
        <DownloadButton :loading="downloadLoading" @download="handleDownload" />
      </view>
    </scroll-view>

    <!-- 底部操作栏 -->
    <ActionButtons @go-home="goHome" @new-analysis="newAnalysis" />

    <!-- 复制链接弹窗 -->
    <view v-if="showShareModal" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Share Report</text>
        <text class="modal-desc">Copy the link below to share the analysis report.</text>
        <view class="link-box">
          <text class="link-text">{{ shareLink }}</text>
        </view>
        <view class="modal-btns">
          <view class="modal-btn-cancel" @tap="showShareModal = false">Cancel</view>
          <view class="modal-btn-confirm" @tap="copyShareLink">Copy Link</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { toPath, toast } from "@/common/utils/util.js";
import { http, urls } from "@/common/api/index.js";
import ResultCard from "./components/ResultCard.vue";
import InfoCard from "./components/InfoCard.vue";
import InfoBlock from "./components/InfoBlock.vue";
import DownloadButton from "./components/DownloadButton.vue";
import ActionButtons from "./components/ActionButtons.vue";

/** 结果ID（从分析页或历史页传入） */
const resultId = ref("");
const loading = ref(true);
const downloadLoading = ref(false);
const showShareModal = ref(false);
const shareLink = ref("");

/** 接口返回的分析结果数据 */
const resultData = ref({});

/** 二元结论：0=阴性(negative)，非0=阳性(positive) */
const isPositive = computed(() => {
  const val = resultData.value.binaryConclusion;
  return val != null && val !== 0;
});

/** 检测信息列表 — 仅渲染接口实际返回的字段 */
const infoItems = computed(() => {
  const items = [];
  if (resultData.value.categoryName) {
    items.push({ label: "Category", value: resultData.value.categoryName });
  }
  if (resultData.value.finishAnalysisTime) {
    items.push({ label: "Analysis Time", value: formatTimeMinute(resultData.value.finishAnalysisTime) });
  }
  return items;
});

/** 将时间字符串截取到分钟（去掉秒），如 "2026-07-08 15:10:17" → "2026-07-08 15:10" */
function formatTimeMinute(time) {
  if (!time) return "";
  return String(time).slice(0, 16);
}

/** 建议标题 */
const recommendTitle = computed(() => "Recommendation");

/** 注意事项标题 */
const noteTitle = computed(() => "Note");

/** 免责声明标题 */
const disclaimerTitle = computed(() =>
  isPositive.value ? "Disclaimer (Important)" : "Disclaimer",
);

onLoad((options) => {
  resultId.value = options?.id || "";
  if (resultId.value) {
    fetchResultDetail();
  } else {
    /* 兼容旧的 type 参数方式 */
    loading.value = false;
  }
});

/** 获取分析结果详情 */
async function fetchResultDetail() {
  loading.value = true;
  try {
    const res = await http.get(urls.aiResult.detail, { id: resultId.value });
    if (res?.success || res?.code === 200) {
      resultData.value = res.result || {};
    } else {
      toast(res?.message || "Failed to load results.");
    }
  } catch (error) {
    toast("Failed to load results.");
  } finally {
    loading.value = false;
  }
}

/** 分享 - 获取PDF链接并弹窗复制 */
async function handleShare() {
  if (!resultId.value) {
    toast("No result ID available.");
    return;
  }

  try {
    uni.showLoading({ title: "Loading..." });
    const res = await http.get(urls.aiResult.pdfLink, { id: resultId.value });
    uni.hideLoading();

    if (res?.success || res?.code === 200) {
      const result = res.result || {};
      if (result.pdfDownloadUrl) {
        shareLink.value = result.pdfDownloadUrl;
        showShareModal.value = true;
      } else if (result.reportStatus === 0) {
        toast("Report is still being generated. Please try again later.");
      } else {
        toast("Failed to get share link.");
      }
    } else {
      toast(res?.message || "Failed to get share link.");
    }
  } catch (error) {
    uni.hideLoading();
    toast("Failed to get share link.");
  }
}

/** 复制分享链接 */
function copyShareLink() {
  if (!shareLink.value) return;
  uni.setClipboardData({
    data: shareLink.value,
    success() {
      toast("Link copied to clipboard");
      showShareModal.value = false;
    },
    fail() {
      toast("Failed to copy link.");
    },
  });
}

/** 下载报告PDF（使用 pdfLink 接口获取下载链接，再调用浏览器下载） */
async function handleDownload() {
  if (!resultId.value) {
    toast("No result ID available.");
    return;
  }

  downloadLoading.value = true;
  try {
    /* 使用 pdfLink 接口获取下载链接 */
    const res = await http.get(urls.aiResult.pdfLink, { id: resultId.value });
    if (res?.success || res?.code === 200) {
      const result = res.result || {};
      if (result.pdfDownloadUrl) {
        downloadPdfFile(result.pdfDownloadUrl);
      } else if (result.reportStatus === 0) {
        downloadLoading.value = false;
        toast("Report is still being generated. Please try again later.");
      } else {
        downloadLoading.value = false;
        toast("No download URL available.");
      }
    } else {
      downloadLoading.value = false;
      toast(res?.message || "Failed to download report.");
    }
  } catch (error) {
    downloadLoading.value = false;
    toast("Failed to download report.");
  }
}

/**
 * 跨平台下载PDF：App端下载后打开，H5端浏览器直接下载
 * 使用 uni-app 条件编译区分平台
 */
function downloadPdfFile(url) {
  // #ifdef APP-PLUS
  downloadAndOpenPdf(url);
  // #endif

  // #ifdef H5
  downloadPdfInH5(url);
  // #endif

  // #ifdef MP-WEIXIN
  downloadAndOpenPdf(url);
  // #endif
}

/** App/小程序端：下载PDF后打开 */
function downloadAndOpenPdf(url) {
  uni.showLoading({ title: "Downloading..." });
  uni.downloadFile({
    url,
    success(res) {
      if (res.statusCode === 200) {
        uni.openDocument({
          filePath: res.tempFilePath,
          fileType: "pdf",
          showMenu: true,
          success() {
            toast("Report opened successfully");
          },
          fail() {
            toast("Unable to open the file.");
          },
        });
      } else {
        toast("Download failed.");
      }
    },
    fail() {
      toast("Download failed. Please check your network.");
    },
    complete() {
      uni.hideLoading();
      downloadLoading.value = false;
    },
  });
}

/** H5端：通过浏览器直接下载PDF */
function downloadPdfInH5(url) {
  const link = document.createElement("a");
  link.href = url;
  link.download = `report_${resultId.value}.pdf`;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  toast("Report download started");
  downloadLoading.value = false;
}

/** 新建分析 */
function newAnalysis() {
  toPath({ path: "/pages/home/index", type: "reLaunch" });
}

/** 返回首页 */
function goHome() {
  toPath({ path: "/pages/home/index", type: "reLaunch" });
}
</script>

<style scoped>
/* === 页面容器 === */
.result-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: #f0fdff;
}

/* === 顶部导航栏内容 === */
.nav-left {
  display: flex;
  flex-direction: column;
}

.nav-left-title {
  font-size: 32rpx;
  font-weight: 700;
  color: #164e63;
}

.nav-left-sub {
  font-size: 22rpx;
  color: #64748b;
  margin-top: 4rpx;
}

.share-btn {
  display: flex;
  align-items: center;
  align-self: center;
  gap: 8rpx;
  padding: 12rpx 20rpx;
  border-radius: 24rpx;
  border: 2rpx solid #bae6fd;
  background-color: transparent;
}

.share-text {
  font-size: 24rpx;
  font-weight: 500;
  color: #0891b2;
}

/* === 可滚动区域 === */
.result-scroll {
  flex: 1;
  min-height: 0;
}

.result-body {
  padding: 32rpx;
  padding-bottom: 0;
}

/* === 报告编号 === */
.report-id {
  display: block;
  text-align: center;
  color: #94a3b8;
  font-size: 22rpx;
  padding: 16rpx 0 8rpx;
}

/* === 加载 spinner === */
.spin-sm {
  width: 32rpx;
  height: 32rpx;
  border: 4rpx solid rgba(8, 145, 178, 0.2);
  border-top-color: #0891b2;
  border-radius: 50%;
  animation: spinSm 0.7s linear infinite;
}

@keyframes spinSm {
  to {
    transform: rotate(360deg);
  }
}

/* === 复制链接弹窗 === */
.modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
}

.modal-box {
  width: 100%;
  max-width: 640rpx;
  background: #ffffff;
  border-radius: 48rpx;
  padding: 56rpx 48rpx;
  text-align: center;
  box-shadow: 0 40rpx 120rpx rgba(0, 0, 0, 0.2);
}

.modal-title {
  display: block;
  color: #164e63;
  font-size: 36rpx;
  font-weight: 700;
  margin-bottom: 16rpx;
}

.modal-desc {
  display: block;
  color: #64748b;
  font-size: 26rpx;
  line-height: 1.6;
  margin-bottom: 28rpx;
}

.link-box {
  background: #f0fdff;
  border: 2rpx solid #bae6fd;
  border-radius: 20rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 32rpx;
}

.link-text {
  font-size: 22rpx;
  color: #0891b2;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  word-break: break-all;
}

.modal-btns {
  display: flex;
  gap: 20rpx;
}

.modal-btn-cancel {
  flex: 1;
  padding: 24rpx;
  border-radius: 28rpx;
  border: 3rpx solid #bae6fd;
  color: #0891b2;
  font-size: 28rpx;
  font-weight: 500;
  text-align: center;
}

.modal-btn-confirm {
  flex: 1;
  padding: 24rpx;
  border-radius: 28rpx;
  background-color: #0891b2;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  text-align: center;
}
</style>
