<template>
  <!-- App 端 scroll-view 依赖父级明确高度；min-h-screen 会导致内容区高度为 0，只剩导航标题 -->
  <view
    class="analyzing-page-fallback h-screen bg-[linear-gradient(180deg,#f0fdff,#ecfeff)] flex flex-col overflow-hidden"
  >
    <!-- 导航栏 -->
    <cu-nav-bar
      title-text="AI Analysis in Progress"
      background="#ffffff"
      color="#164e63"
      :is-back="true"
    />

    <!-- 分析内容区：flex-1 + h-0 让原生 scroll-view 拿到可算高度 -->
    <scroll-view scroll-y class="analyzing-scroll-fallback flex-1 min-h-0 h-0">
      <view class="py-48 px-32 pb-40 flex flex-col items-center gap-28">
        <!-- 进度核心区 -->
        <view
          class="w-full bg-[linear-gradient(135deg,#fff,#f0fdff)] rounded-40 py-44 px-40 border-2 border-[#bae6fd] shadow-[0_8rpx_40rpx_rgba(8,145,178,0.1)]"
        >
          <view class="flex items-center justify-between mb-32">
            <text
              class="text-72 font-800 text-[#0891b2] tracking-[-3rpx] leading-none"
              >{{ progress }}%</text
            >
            <view class="text-right">
              <text class="block text-40 font-700 text-[#0f172a] leading-none"
                >~{{ remainTime }}s</text
              >
              <text class="block text-20 text-[#64748b] mt-6"
                >Est. Remaining</text
              >
            </view>
          </view>
          <view class="w-full h-24 bg-[#e0f7fa] rounded-12 overflow-hidden">
            <view
              class="h-full bg-[linear-gradient(90deg,#22d3ee,#0891b2,#0e7490)] rounded-12 shadow-[0_0_16rpx_rgba(8,145,178,0.3)] relative"
              :style="{
                width: progress + '%',
                transition: 'width 0.15s linear',
              }"
            >
              <!-- shimmer 流光效果：进度 >= 90% 且未完成时显示 -->
              <view
                v-if="showShimmer"
                class="progress-shimmer"
              />
            </view>
          </view>
          <view class="flex justify-between mt-20">
            <text class="text-20 text-[#94a3b8] font-500"
              >Analysis Progress</text
            >
            <text class="text-20 text-[#64748b]">{{ progress }} / 100</text>
          </view>
        </view>

        <!-- 步骤流程 -->
        <view
          class="w-full bg-white rounded-36 py-32 px-36 border-2 border-[#e0f7fa] shadow-[0_4rpx_24rpx_rgba(8,145,178,0.06)]"
        >
          <text class="block text-[#0f172a] text-26 font-700 mb-28"
            >Processing Steps</text
          >
          <view class="relative flex justify-between">
            <view
              class="absolute top-28 left-0 right-0 h-6 bg-[#e0f7fa] rounded-3 z-0"
            />
            <view
              class="absolute top-28 left-0 h-6 rounded-3 z-1"
              :style="{
                width: progress + '%',
                background: 'linear-gradient(90deg, #22d3ee, #0891b2)',
                transition: 'width 0.15s linear',
              }"
            />

            <view
              v-for="(s, i) in steps"
              :key="i"
              class="flex flex-col items-center gap-16 relative z-2 flex-1"
            >
              <view
                class="w-56 h-56 rounded-full text-22 font-700 flex items-center justify-center border-4"
                :style="{
                  backgroundColor:
                    progress >= i * 20 + 10 ? '#0891b2' : '#e0f7fa',
                  color: progress >= i * 20 + 10 ? '#ffffff' : '#94a3b8',
                  borderColor:
                    progress >= i * 20 + 10 ? '#0891b2' : 'transparent',
                  boxShadow:
                    currentStep === i
                      ? '0 0 28rpx rgba(8,145,178,0.35)'
                      : 'none',
                  transition: 'all 0.3s ease',
                }"
              >
                {{ i + 1 }}
              </view>
              <text
                class="text-18 whitespace-nowrap"
                :style="{
                  color: progress >= i * 20 + 10 ? '#0891b2' : '#94a3b8',
                  fontWeight: currentStep === i ? 700 : 500,
                  transition: 'all 0.3s ease',
                }"
              >
                {{ s }}
              </text>
            </view>
          </view>
        </view>

        <!-- 文件信息 -->
        <view
          class="w-full bg-white rounded-32 py-28 px-32 border-2 border-[#e0f7fa] flex items-center gap-24 shadow-[0_4rpx_16rpx_rgba(8,145,178,0.04)] overflow-hidden"
        >
          <view
            class="size-76 rounded-22 bg-[linear-gradient(135deg,#ecfeff,#e0f2fe)] flex items-center justify-center flex-shrink-0"
          >
            <image
              src="/static/images/analyze/file-icon.png"
              mode="aspectFit"
              class="size-36"
            />
          </view>
          <view class="flex-1 min-w-0">
            <text class="block text-[#0f172a] text-26 font-600 truncate">{{
              fileName || "Analyzing video..."
            }}</text>
            <text class="block text-[#94a3b8] text-22 mt-1">{{
              statusText
            }}</text>
          </view>
        </view>

        <!-- 失败提示 -->
        <!-- <view
          v-if="analysisFailed"
          class="w-full bg-[#fef2f2] border-2 border-[#fecaca] rounded-32 py-28 px-32"
        >
          <text class="block text-[#dc2626] text-28 font-600 mb-8"
            >Analysis Failed</text
          >
          <text class="block text-[#991b1b] text-24 leading-[1.6]">{{
            failReason || "An error occurred during analysis. Please try again."
          }}</text>
        </view> -->
      </view>
    </scroll-view>

    <!-- 底部操作栏 -->
    <view v-if="analysisComplete || analysisFailed" class="analyzing-footer">
      <button class="btn-back-home" @tap="goHome">Back to Home</button>
      <button v-if="analysisComplete" class="btn-view-result" @tap="viewResult">
        View Results
      </button>
      <button
        v-if="analysisFailed"
        class="btn-view-result"
        @tap="retryAnalysis"
      >
        Retry
      </button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { toPath } from "@/common/utils/util.js";
import { http, urls } from "@/common/api/index.js";

const progress = ref(0);
const remainTime = ref(30);
const analysisComplete = ref(false);
const analysisFailed = ref(false);
const analysisResultReady = ref(false); /* 轮询已返回成功，但进度条可能还没到100% */
const failReason = ref("");
const fileName = ref("");

/** 是否显示 shimmer 流光效果：进度 >= 90% 且分析未完成且未失败 */
const showShimmer = computed(() => {
  return progress.value >= 90 && !analysisComplete.value && !analysisFailed.value;
});
let progressTimer = null;
let pollTimer = null;

/** 页面是否仍然活跃（离开页面后置 false，防止异步回调触发跳转） */
const isPageActive = ref(false);

/** 从首页传入的参数 */
const taskId = ref("");
const taskNo = ref("");
const resultId = ref("");
const videoUploadId = ref("");

const TOTAL_DURATION = 30; /* 假进度条走满的秒数 */

/** 轮询初始延迟（20s） */
const POLL_INITIAL_DELAY = 20000;
/** 轮询间隔（5s） */
const POLL_INTERVAL = 5000;

const steps = computed(() => [
  "Decode",
  "Quality",
  "Encrypt",
  "AI Model",
  "Aggregate",
]);

/**
 * 当前高亮步骤
 * 5个圆圈均匀分布在进度条上，圆心位于 10%/30%/50%/70%/90%
 * 进度条经过圆心后该步骤才高亮
 */
const currentStep = computed(() => {
  if (progress.value >= 100) return 5;
  if (progress.value < 10) return -1;
  return Math.floor((progress.value - 10) / 20);
});

/** 文件信息区状态文本 */
const statusText = computed(() => {
  if (analysisFailed.value) return "Analysis Failed";
  if (analysisComplete.value) return "Analysis Complete";
  if (progress.value >= 99) return "Finalizing...";
  return "Analyzing";
});

onLoad((options) => {
  isPageActive.value = true;
  videoUploadId.value = options?.uploadId || "";
  fileName.value = decodeURIComponent(options?.fileName || "");

  /* 进入页面立即提交分析任务 */
  submitTask();
});

onShow(() => {
  /* 页面重新显示时，如果分析已完成，保持进度100% */
  if (analysisComplete.value) {
    progress.value = 100;
  }
});

/** 提交AI分析任务 */
async function submitTask() {
  if (!videoUploadId.value) {
    handleAnalysisFail("Missing video upload ID.");
    return;
  }

  try {
    const res = await http.post(urls.aiTask.submit, {
      videoUploadId: Number(videoUploadId.value),
    });

    /* 等待响应期间页面可能已被销毁 */
    if (!isPageActive.value) return;

    if (res?.success || res?.code === 200) {
      const result = res.result || {};
      taskId.value = result.taskId || "";
      taskNo.value = result.taskNo || "";

      /* 提交成功，启动假进度条 + 延迟轮询 */
      startFakeProgress();
      startPolling();
    } else {
      handleAnalysisFail(res?.message || "Failed to submit analysis task.");
    }
  } catch (error) {
    if (!isPageActive.value) return;
    handleAnalysisFail(error?.message || "Network error, please try again.");
  }
}

/** 假进度条：30秒内从0走到99%，到99%后停住等轮询结果 */
function startFakeProgress() {
  const startTs = Date.now();
  const maxProgress = 99;

  progressTimer = setInterval(() => {
    const elapsed = Date.now() - startTs;
    const ratio = Math.min(elapsed / (TOTAL_DURATION * 1000), 1);
    /* 用缓动函数让进度条前期快后期慢，更自然 */
    const eased = 1 - Math.pow(1 - ratio, 2);
    progress.value = Math.min(Math.round(eased * maxProgress), maxProgress);
    remainTime.value = Math.max(0, Math.ceil(TOTAL_DURATION - elapsed / 1000));

    if (ratio >= 1) {
      /* 到99%了，等轮询返回结果 */
      progress.value = maxProgress;
      remainTime.value = 0;
      clearInterval(progressTimer);
      progressTimer = null;

      /* 如果轮询已经返回成功，进度条直接走到100%并进入页面 */
      if (analysisResultReady.value) {
        finishProgressAndGoResult();
      }
    }
  }, 100);
}

/**
 * 进度条在1s内从当前值走到100%，然后跳转结果页
 * 仅在页面仍然活跃时执行跳转
 */
function finishProgressAndGoResult() {
  /* 先停掉假进度条定时器 */
  if (progressTimer) {
    clearInterval(progressTimer);
    progressTimer = null;
  }

  const startProgress = progress.value;
  const duration = 1000; /* 1秒内走到100% */
  const startTime = Date.now();

  progressTimer = setInterval(() => {
    const elapsed = Date.now() - startTime;
    const ratio = Math.min(elapsed / duration, 1);
    progress.value = Math.round(startProgress + (100 - startProgress) * ratio);
    remainTime.value = 0;

    if (ratio >= 1) {
      progress.value = 100;
      analysisComplete.value = true;
      clearInterval(progressTimer);
      progressTimer = null;

      /* 短暂展示100%后跳转结果页 */
      setTimeout(() => {
        if (!isPageActive.value) return;
        toPath({
          path: "/pages/result/index",
          query: { id: resultId.value || taskId.value },
          type: "redirectTo",
        });
      }, 200);
    }
  }, 16);
}

/**
 * 轮询查询分析任务状态
 * 提交成功后先等20s再首次查询，之后每5s查询一次
 * 离开页面后停止轮询，分析结果可在历史记录中查看
 */
function startPolling() {
  const doPoll = async () => {
    /* 已完成或已失败，不再轮询 */
    if (analysisComplete.value || analysisFailed.value) return;
    /* 页面已离开，停止轮询 */
    if (!isPageActive.value) return;

    try {
      const idToUse = taskId.value || taskNo.value;
      if (!idToUse) return;

      const res = await http.get(urls.aiTask.detail, { id: idToUse });

      /* 等待响应期间页面可能已被销毁 */
      if (!isPageActive.value) return;

      if (res?.success || res?.code === 200) {
        const result = res.result || {};
        const status = result.analysisStatus;

        /* analysisStatus: 0待处理 1分析中 2已完成 3失败 */
        if (status === 2) {
          onAnalysisComplete(result);
          return;
        }
        if (status === 3) {
          handleAnalysisFail(result.failReason || "Analysis failed on server.");
          return;
        }
        /* 0或1继续轮询 */
      }
    } catch (error) {
      console.error("[analyzing] poll error:", error);
      if (!isPageActive.value) return;
      handleAnalysisFail(error?.message || "Network error during analysis.");
      return;
    }

    /* 继续下一次轮询（5s间隔） */
    if (!isPageActive.value) return;
    pollTimer = setTimeout(doPoll, POLL_INTERVAL);
  };

  /* 首次延迟20秒后开始轮询 */
  pollTimer = setTimeout(doPoll, POLL_INITIAL_DELAY);
}

/** 分析完成回调 */
function onAnalysisComplete(result) {
  /* 停止轮询，进度条定时器由 finishProgressAndGoResult 接管 */
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  resultId.value = result.resultId || "";
  analysisResultReady.value = true;

  /* 无论当前进度是多少，都在1s内走到100%然后跳转 */
  finishProgressAndGoResult();
}

/** 固定失败提示文本 */
const FIXED_FAIL_TEXT = "We were unable to complete the analysis due to a network error or server issue. Please check your connection and try again.";

/**
 * 统一处理分析失败
 * 失败后进度条必须走到100%才能跳转 analysisFailed 页面
 * 失败原因使用固定文本，不展示接口返回的错误信息
 */
function handleAnalysisFail(reason) {
  if (!isPageActive.value) return;

  /* 停止轮询和假进度条 */
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (progressTimer) {
    clearInterval(progressTimer);
  }

  analysisFailed.value = true;
  /* 使用固定失败文本，不再展示接口返回的错误信息 */
  failReason.value = FIXED_FAIL_TEXT;

  /* 进度条必须走到100%才能跳转（与成功流程一致） */
  const startProgress = progress.value;
  const targetProgress = 100;
  const duration = 1000; /* 1秒内走到100% */
  const startTime = Date.now();

  progressTimer = setInterval(() => {
    const elapsed = Date.now() - startTime;
    const ratio = Math.min(elapsed / duration, 1);
    progress.value = Math.round(
      startProgress + (targetProgress - startProgress) * ratio,
    );
    remainTime.value = 0;

    if (ratio >= 1) {
      clearInterval(progressTimer);
      progressTimer = null;

      /* 进度条走完后跳转到失败页面 */
      if (!isPageActive.value) return;
      setTimeout(() => {
        if (!isPageActive.value) return;
        toPath({
          path: "/pages/analysisFailed/index",
          type: "redirectTo",
          query: { failReason: FIXED_FAIL_TEXT },
        });
      }, 300);
    }
  }, 16);
}

/** 停止所有定时器（页面销毁时调用） */
function stopAllTimers() {
  if (progressTimer) {
    clearInterval(progressTimer);
    progressTimer = null;
  }
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

/** 查看结果 */
function viewResult() {
  toPath({
    path: "/pages/result/index",
    query: { id: resultId.value || taskId.value },
    type: "redirectTo",
  });
}

/** 重试分析 */
function retryAnalysis() {
  analysisFailed.value = false;
  failReason.value = "";
  progress.value = 0;
  remainTime.value = TOTAL_DURATION;
  submitTask();
}

/** 返回首页 */
function goHome() {
  toPath({ path: "/pages/home/index", type: "reLaunch" });
}

onUnmounted(() => {
  /* 用户离开页面：停止所有轮询和定时器，不再后台执行
   * 分析结果会在完成后返回到历史记录中，用户可在历史记录查看 */
  isPageActive.value = false;
  stopAllTimers();
});
</script>

<style scoped>
/* App 端：与结果页一致，用明确视口高度兜底（避免 scroll-view 高度塌成 0） */
.analyzing-page-fallback {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.analyzing-scroll-fallback {
  flex: 1;
  min-height: 0;
  height: 0;
}

/* shimmer 流光动画：从左到右循环移动的高亮扫光效果 */
.progress-shimmer {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0.3) 20%,
    rgba(255, 255, 255, 0.6) 50%,
    rgba(255, 255, 255, 0.3) 80%,
    rgba(255, 255, 255, 0) 100%,
    transparent 100%
  );
  animation: shimmer-sweep 1.5s ease-in-out infinite;
  border-radius: inherit;
}

@keyframes shimmer-sweep {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.analyzing-footer {
  padding: 24rpx 28rpx 56rpx;
  background-color: #ffffff;
  border-top: 2rpx solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  position: sticky;
  bottom: 0;
  z-index: 10;
}

.btn-back-home {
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
}

.btn-view-result {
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

.btn-back-home::after,
.btn-view-result::after {
  border: none;
}
</style>
