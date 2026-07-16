<template>
  <view class="min-h-screen bg-[#f0fdff] flex flex-col">
    <!-- 导航栏 -->
    <cu-nav-bar
      title-text="Analysis History"
      background="linear-gradient(135deg,#0891b2,#0e7490)"
      color="#ffffff"
      :is-back="true"
      :is-size="false"
    />

    <!-- 内容区（padding-top 留出状态栏 + 导航栏高度） -->
    <view
      class="flex-1 flex flex-col overflow-hidden"
      :style="{ paddingTop: contentPaddingTop }"
    >
      <!-- 自定义下拉刷新指示器 -->
      <view
        class="refresh-zone"
        :style="{ height: refreshDisplayHeight + 'px' }"
      >
        <view v-if="isRefreshing" class="refresh-spinner" />
        <view
          v-else-if="pullDistance > 0"
          class="refresh-arrow"
          :class="{ 'refresh-arrow--ready': pullDistance >= 40 }"
        />
      </view>

      <!-- 历史列表 -->
      <scroll-view
        scroll-y
        :style="{ height: scrollViewHeight }"
        :lower-threshold="100"
        @scroll="onScroll"
        @scrolltolower="onScrollToLower"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
      >
        <view class="px-36 pb-36">
          <cu-load-list
            :len="historyList.length"
            :load-status="pagination.loadStatus"
            :need-not-data="true"
            :load-text-obj="loadTextObj"
            nd-text="No analysis records available"
            :nd-img-url="''"
            :nd-img-size="0"
          >
            <view class="flex flex-col gap-24">
              <view
                v-for="item in historyList"
                :key="item.id"
                class="flex flex-col gap-16 bg-white rounded-32 p-32 shadow-[0_2rpx_6rpx_rgba(0,0,0,0.05)]"
                :class="{
                  'transition-all active:scale-[0.98]':
                    item.analysis_status === 2,
                }"
                @click="goResult(item)"
              >
                <view class="flex justify-between items-center">
                  <text class="text-28 font-700 text-[#1e293b]">{{
                    item.diseaseName || "Unknown"
                  }}</text>
                  <text
                    class="text-24 font-600 py-6 px-20 rounded-40"
                    :style="{
                      background: getStatusStyle(
                        item.analysisResult,
                        item.analysis_status,
                      ).bg,
                      color: getStatusStyle(
                        item.analysisResult,
                        item.analysis_status,
                      ).color,
                    }"
                  >
                    {{ item.analysisResult }}
                  </text>
                </view>

                <view class="flex gap-24 text-24 text-[#64748b]">
                  <text v-if="item.analysistime">{{ formatTimeMinute(item.analysistime) }}</text>
                  <text
                    v-if="
                      item.analysis_status === 2 &&
                      item.confidenceScore !== undefined &&
                      item.confidenceScore !== null
                    "
                  >
                    Confidence {{ (item.confidenceScore * 100).toFixed(1) }}%
                  </text>
                </view>
              </view>
            </view>
          </cu-load-list>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { toPath } from "@/common/utils/util.js";
import { http, urls } from "@/common/api/index.js";
import { useLoadList } from "@/hooks/useLoadList.js";
import { useSystemUtil } from "@/hooks/useSystemUtil.js";

/** 状态栏 + 导航栏高度（px） */
const { narBarHeight, windowHeight } = useSystemUtil();
const contentPaddingTop = computed(
  () => `${narBarHeight + uni.upx2px(36)}px`,
);

/** scroll-view 可用高度 = 屏幕高度 - 导航栏区域高度 - 上方间距 */
const scrollViewHeight = computed(
  () => `${windowHeight - narBarHeight - uni.upx2px(36)}px`,
);

const historyList = ref([]);

/** 英文加载文案 */
const loadTextObj = {
  contentdown: "Pull up to load more",
  contentrefresh: "Loading...",
  contentnomore: "No more records",
};

const { pagination, init, scrolltolower } = useLoadList({
  listData: historyList,
  getList: fetchHistory,
  isOnPullDownRefresh: false,
  isOnReachBottom: false,
});

// ==================== 自定义下拉刷新 ====================

const isRefreshing = ref(false);
const REFRESH_THRESHOLD = 40;
const MAX_PULL = 40;
const scrollTop = ref(0);
const startY = ref(0);
const isPulling = ref(false);
const pullDistance = ref(0);

const refreshDisplayHeight = computed(() => {
  if (isRefreshing.value) return MAX_PULL;
  return pullDistance.value;
});

function onScroll(e) {
  scrollTop.value = e.detail.scrollTop;
}

function onTouchStart(e) {
  if (scrollTop.value <= 0 && !isRefreshing.value) {
    startY.value = e.touches[0].clientY;
    isPulling.value = true;
  }
}

function onTouchMove(e) {
  if (!isPulling.value || isRefreshing.value) return;
  const deltaY = e.touches[0].clientY - startY.value;
  if (deltaY > 0) {
    pullDistance.value = Math.min(deltaY * 0.5, MAX_PULL);
  }
}

function onTouchEnd() {
  if (!isPulling.value) return;
  isPulling.value = false;
  if (pullDistance.value >= REFRESH_THRESHOLD) {
    doRefresh();
  } else {
    pullDistance.value = 0;
  }
}

async function doRefresh() {
  isRefreshing.value = true;
  pullDistance.value = 0;
  init();
  await fetchHistory();
  isRefreshing.value = false;
  pullDistance.value = 0;
}

// ==================== 数据请求 ====================

/** 将时间字符串截取到分钟（去掉秒），如 "2026-07-08 17:19:05" → "2026-07-08 17:19" */
function formatTimeMinute(time) {
  if (!time) return "";
  return String(time).slice(0, 16);
}

/** 获取历史分析记录 */
async function fetchHistory() {
  try {
    const res = await http.get(urls.aiResult.history, {
      pageNo: pagination.pageNo,
      pageSize: pagination.pageSize,
    });

    if (res?.success || res?.code === 200) {
      const result = res.result || {};
      const list = Array.isArray(result)
        ? result
        : result.records || result.list || [];

      if (pagination.pageNo === 1) {
        historyList.value = list;
      } else {
        historyList.value = [...historyList.value, ...list];
      }

      const total = result.total || list.length;
      if (
        historyList.value.length >= total ||
        list.length < pagination.pageSize
      ) {
        pagination.loadStatus = "noMore";
      } else {
        pagination.loadStatus = "more";
      }
    } else {
      pagination.loadStatus = "noMore";
    }
  } catch (error) {
    console.error("[history] fetchHistory error:", error);
    pagination.loadStatus = "noMore";
  }
}

/** scroll-view 触底加载更多 */
function onScrollToLower() {
  scrolltolower();
}

onMounted(() => {
  fetchHistory();
});

/** 跳转结果详情页（只有分析状态为2-已完成时可点击进入） */
function goResult(item) {
  if (item.analysis_status !== 2) {
    return;
  }
  toPath({
    path: "/pages/result/index",
    query: { id: item.id },
  });
}

function getStatusStyle(analysisResult, analysisStatus) {
  if (analysisStatus === 0 || analysisStatus === 1) {
    return { bg: "#E8F0FE", color: "#1A5FB4" };
  }
  if (analysisStatus === 3) {
    return { bg: "#F0F0F0", color: "#5C5C5C" };
  }
  const result = String(analysisResult).toLowerCase();
  if (result === "1" || result === "positive") {
    return { bg: "#FCEAEA", color: "#A1232B" };
  }
  if (result === "0" || result === "negative") {
    return { bg: "#E6F5EE", color: "#0E6245" };
  }
  return { bg: "#E6F5EE", color: "#0E6245" };
}
</script>

<style scoped>
/* 自定义下拉刷新指示器 */
.refresh-zone {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  transition: height 0.2s ease;
}

.refresh-zone:has(.refresh-spinner) {
  transition: none;
}

/* 刷新中转圈 */
.refresh-spinner {
  width: 36rpx;
  height: 36rpx;
  border: 4rpx solid rgba(8, 145, 178, 0.2);
  border-top-color: #0891b2;
  border-radius: 50%;
  animation: refresh-spin 0.6s linear infinite;
}

/* 下拉中的箭头 */
.refresh-arrow {
  width: 20rpx;
  height: 20rpx;
  border-right: 4rpx solid #0891b2;
  border-bottom: 4rpx solid #0891b2;
  transform: rotate(45deg) translateY(-4rpx);
  transition: transform 0.2s;
}

.refresh-arrow--ready {
  transform: rotate(225deg) translateY(-4rpx);
}

@keyframes refresh-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
