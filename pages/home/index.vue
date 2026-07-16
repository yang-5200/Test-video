<template>
  <view class="min-h-screen bg-page flex flex-col">
    <!-- Header（固定在顶部 + 渐变背景 + 沉浸式导航栏 + 内容区） -->
    <view
      class="fixed left-0 top-0 z-50 w-full h-[230rpx] bg-[linear-gradient(135deg,#0891b2,#0e7490)] overflow-hidden px-36 pt-80"
    >
      <!-- 沉浸式导航栏（叠在 header 内顶部） -->
      <cu-nav-bar
        class="absolute top-0 left-0 w-full z-50"
        title-text=""
        :background="'transparent'"
        color="#fff"
        :is-back="false"
        :is-size="false"
      />
      <!-- 左侧文本（上下结构） -->
      <view class="flex flex-col justify-center h-full">
        <text class="text-white/70 text-24">
          {{ greetingText }} {{ userName }}
        </text>
        <text class="text-white text-44 font-bold leading-tight">
          AI-Assisted Screening
        </text>
      </view>
      <!-- 头像（右上角） -->
      <view class="absolute right-36 top-90 z-[60]" @click="toProfile">
        <view
          class="size-72 rounded-full bg-white/20 border border-white/30 flex items-center justify-center"
        >
          <image src="/static/images/home/home-avatar.png" class="size-32" />
        </view>
      </view>
      <!-- 装饰圆圈（相对于 230rpx header 容器定位） -->
      <view
        class="absolute -top-40 -right-60 size-240 rounded-full bg-white/10"
      />
      <view
        class="absolute bottom--20 right-104 size-160 rounded-full bg-white/10"
      />
    </view>

    <!-- 可滚动内容区（顶部留出固定 header 的 230rpx 空间） -->
    <view class="flex-1 flex flex-col overflow-hidden" style="padding-top: 230rpx">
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

      <scroll-view
        scroll-y
        class="flex-1"
        @scroll="onScroll"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
      >
      <!-- 1. 疾病分类 -->
      <view class="pt-20 px-28">
        <view
          class="flex items-center gap-12 mb-20 text-primary-darker text-26 font-[600]"
        >
          <image
            src="/static/images/home/category-grid.png"
            mode="aspectFit"
            class="size-26"
          />
          <text>Disease Category</text>
        </view>
        <view class="flex flex-wrap gap-x-20 gap-y-20">
          <view
            v-for="cat in categories"
            :key="cat.id"
            class="cat-card"
            :class="{ 'cat-card--active': selectedCat === cat.id }"
            @click="selectCat(cat.id)"
          >
            <view
              class="size-80 rounded-24 flex items-center justify-center flex-shrink-0 bg-[#f0f9ff]"
            >
              <image :src="cat.icon" mode="aspectFit" class="size-80" />
            </view>
            <text class="cat-card__label">{{ cat.label }}</text>
          </view>

          <!-- <view v-for="cat in categories" :key="cat.id" class="cat-card"
					:class="{ 'cat-card--active': selectedCat === cat.id }" @click="selectCat(cat.id)">
					<view class="size-80 rounded-24 flex items-center justify-center flex-shrink-0 bg-[#f0f9ff]">
						<image :src="cat.icon" mode="aspectFit" class="size-56" />
					</view>
					<text class="cat-card__label">{{ cat.label }}</text>
				</view> -->
        </view>
      </view>

      <!-- 2. 上传视频（使用 video-upload-card 组件） -->
      <view class="pt-32 px-28 py-16">
        <view class="flex flex-col gap-10 mb-20">
          <view class="flex items-center gap-10 text-primary-darker text-26">
            <image
              src="/static/images/home/file-icon.png"
              mode="aspectFit"
              class="size-26"
            />
            <text class="upload-wenzi text-[#164e63] font-600"
              >Upload Diagnostic Video</text
            >
          </view>
        <view
          class="cat-badge"
          :class="{ 'cat-badge--selected': selectedCat }"
        >
          <text>{{ catBadgeText }}</text>
        </view>
        </view>

        <!-- 视频上传组件（来源选择 + 进度展示 + 文件信息） -->
        <video-upload-card
          ref="uploadCardRef"
          :disease-code="selectedCat"
          @select-src="onSelectSrc"
          @success="onUploadSuccess"
          @error="onUploadError"
        />
      </view>
      </scroll-view>
    </view>

    <!-- 底部操作栏（一直显示两个按钮）-->
    <cu-page-footer :is-fixed="true">
      <view class="home-footer">
        <button
          class="btn-reselect"
          :disabled="!canReselect"
          @click="handleReselect"
        >
          Reselect
        </button>
        <button
          class="btn-analyze"
          :disabled="!canStartAnalyze"
          @click="startAnalysis"
        >
          Start AI Analysis
        </button>
      </view>
    </cu-page-footer>

    <!-- "重新选择"确认弹窗 -->
    <view v-if="showReselectModal" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Change Disease Category?</text>
        <text class="modal-desc"
          >Are you sure you want to change your selection?</text
        >
        <view class="modal-btns">
          <button class="modal-btn-cancel" @click="showReselectModal = false">
            Cancel
          </button>
          <button class="modal-btn-confirm" @click="confirmReselect">
            Continue
          </button>
        </view>
      </view>
    </view>

    <!-- "算法未开放"弹窗 -->
    <view v-if="showUnavailableModal" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Coming Soon</text>
        <text class="modal-desc"
          >The AI algorithm for "{{ unavailableLabel }}" is not yet available.
          Please check back later.</text
        >
        <button class="modal-btn" @click="showUnavailableModal = false">
          I Understand
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useUserStore } from "@/stores/user.js";
import { useDiseaseStore } from "@/stores/disease.js";
import { toPath } from "@/common/utils/util.js";
import VideoUploadCard from "@/components/video-upload-card/video-upload-card.vue";
import { useNavbarImmerse } from "@/hooks/useNavbarImmerse.js";

const userStore = useUserStore();
const diseaseStore = useDiseaseStore();

/** 沉浸式导航栏 */
const { navbarImmerse } = useNavbarImmerse({ rgb: "8, 145, 178", height: 180 });

/** 疾病分类 — 从 store 获取，下拉刷新时更新 */
const selectedCat = ref("");
const categories = computed(() => diseaseStore.categories);

/** 下拉刷新状态 */
const isRefreshing = ref(false);

/** 手动下拉刷新相关 */
const REFRESH_THRESHOLD = 40; /* 触发刷新的阈值（px） */
const MAX_PULL = 40; /* 最大下拉距离（px） */
const scrollTop = ref(0);
const startY = ref(0);
const isPulling = ref(false);
const pullDistance = ref(0);

/** 指示器显示高度 */
const refreshDisplayHeight = computed(() => {
  if (isRefreshing.value) return MAX_PULL;
  return pullDistance.value;
});

/** 需要填写症状信息的分类由后端 needFeature 字段驱动，不再硬编码 */

/** "算法未开放"弹窗 */
const showUnavailableModal = ref(false);
const unavailableLabel = ref("");

/** 视频上传组件 ref */
const uploadCardRef = ref(null);

/** 后端返回的问候语文本（接口未对接,暂为空,前端时间兜底） */
const backendGreeting = ref("");

/** 根据当前时间生成问候语,后端有返回则优先使用 */
const greetingText = computed(() => {
  if (backendGreeting.value) return backendGreeting.value;
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good morning,";
  if (hour >= 12 && hour < 18) return "Good afternoon,";
  return "Good evening,";
});

/** 用户名（后端返回优先,兜底英文） */
const userName = computed(() => userStore.userInfo?.realName || "");

/** 当前选中的分类名 */
const selectedCatLabel = computed(() => {
  const cat = categories.value.find((c) => c.id === selectedCat.value);
  return cat ? cat.label : "";
});

/** 选中状态标签文本 */
const catBadgeText = computed(() =>
  selectedCat.value ? `Selected: ${selectedCatLabel.value}` : "Please select",
);

/** 是否可以重新选择（选择了疾病分类、或上传中、暂停、上传成功都可以重新选择） */
const canReselect = computed(() => {
  /* 已选择疾病分类 */
  if (selectedCat.value) return true;
  /* 上传中/暂停/成功状态 */
  const stage = uploadCardRef.value?.getStage?.();
  return stage && stage !== 'idle';
});

/** "重新选择"确认弹窗 */
const showReselectModal = ref(false);

/** 是否可以开始分析 */
const canStartAnalyze = computed(() => {
  return uploadCardRef.value?.canAnalyze() || false;
});

// ==================== 疾病分类 ====================

/** 获取病种类型列表（委托给 disease store） */
async function fetchDiseaseTypes() {
  await diseaseStore.fetchDiseaseTypes();
}

/** scroll 滚动事件，记录 scrollTop */
function onScroll(e) {
  scrollTop.value = e.detail.scrollTop;
}

/** 触摸开始：仅在顶部时允许下拉 */
function onTouchStart(e) {
  if (scrollTop.value <= 0 && !isRefreshing.value) {
    startY.value = e.touches[0].clientY;
    isPulling.value = true;
  }
}

/** 触摸移动：计算下拉距离，带阻尼效果 */
function onTouchMove(e) {
  if (!isPulling.value || isRefreshing.value) return;
  const deltaY = e.touches[0].clientY - startY.value;
  if (deltaY > 0) {
    /* 阻尼 0.5，且不超过 MAX_PULL */
    pullDistance.value = Math.min(deltaY * 0.5, MAX_PULL);
  }
}

/** 触摸结束：超过阈值则刷新，否则回弹 */
function onTouchEnd() {
  if (!isPulling.value) return;
  isPulling.value = false;
  if (pullDistance.value >= REFRESH_THRESHOLD) {
    doRefresh();
  } else {
    pullDistance.value = 0;
  }
}

/** 执行下拉刷新 */
async function doRefresh() {
  isRefreshing.value = true;
  pullDistance.value = 0;
  await fetchDiseaseTypes();
  isRefreshing.value = false;
  pullDistance.value = 0;
}

/** 选择分类 */
function selectCat(id) {
  const cat = categories.value.find((c) => c.id === id);
  if (!cat) return;

  /* 上传中/暂停时禁止切换分类，避免上传记录与实际分类不一致 */
  const uploadStage = uploadCardRef.value?.getStage?.();
  if (uploadStage === 'uploading' || uploadStage === 'paused') {
    uni.showToast({
      title: "Cannot switch category during upload",
      icon: "none",
    });
    return;
  }

  // 状态为0（未上线），弹窗提示
  if (cat.status === 0) {
    unavailableLabel.value = cat.label;
    showUnavailableModal.value = true;
    return;
  }

  selectedCat.value = id;
  /* needFeature 为 1 时跳转症状填写页 */
  if (cat.needFeature === 1) {
    toPath({
      path: "/pages/symptom-info/index",
      query: { catId: id, catLabel: cat?.label || id },
    });
  }
}

// ==================== 视频上传（委托给组件） ====================

/** 来源选择回调 */
function onSelectSrc(srcType) {
  /* 可以在这里做额外处理，如埋点等 */
  console.log("[home] source selected:", srcType);
}

/** 上传成功回调 */
function onUploadSuccess(result) {
  console.log("[home] upload success:", result);
}

/** 上传失败回调 */
function onUploadError(error) {
  console.error("[home] upload error:", error);
}

/** 用户点 Reselect（弹出确认弹窗） */
function handleReselect() {
  showReselectModal.value = true;
}

/** 确认重新选择 */
function confirmReselect() {
  showReselectModal.value = false;
  /* 终止上传（如果在上传中/暂停） */
  uploadCardRef.value?.reset();
  /* 清除疾病分类选择 */
  selectedCat.value = "";
}

/** 开始分析 */
function startAnalysis() {
  if (!selectedCat.value) {
    selectedCat.value = "other";
  }
  /* 标记上传成功已被消费，从分析页回来后组件会自动重置为初始状态 */
  uploadCardRef.value?.markSuccessConsumed();
  const uploadResult = uploadCardRef.value?.getUploadResult();
  toPath({
    path: "/pages/analyzing/index",
    query: {
      cat: selectedCat.value,
      uploadId: uploadCardRef.value?.getUploadId() || "",
      fileName: encodeURIComponent(
        uploadResult?.fileName ||
          uploadCardRef.value?.getFilePath()?.split("/").pop() ||
          "",
      ),
    },
  });
}

// ==================== 导航跳转 ====================

/** 跳转个人中心 */
function toProfile() {
  toPath("/pages/profile/index");
}

/** 跳转历史记录 */
function toHistory() {
  toPath("/pages/history/index");
}

/** 跳转结果页 */
function toResult(record) {
  toPath({ path: "/pages/result/index", query: { type: record.type } });
}

// ==================== 事件监听（兼容旧版） ====================

/** 接收症状信息填写结果 */
function handleSymptomSubmitted(data) {
  if (!data) return;
  selectedCat.value = data.catId || selectedCat.value;
  uni.showToast({ title: "Saved", icon: "success" });
}

onMounted(() => {
  /* 首次进入或 store 为空时拉取；已有缓存则静默刷新 */
  if (!diseaseStore.loaded) {
    fetchDiseaseTypes();
  }
  uni.$on("symptom-submitted", handleSymptomSubmitted);
});

onUnmounted(() => {
  uni.$off("symptom-submitted", handleSymptomSubmitted);
});
</script>

<style>
/* uni-app button 默认边框重置 */
.btn-reselect::after,
.btn-analyze::after {
  border: none;
}
</style>

<style scoped>
/* 自定义下拉刷新指示器 */
.refresh-zone {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  transition: height 0.2s ease;
}

/* 刷新中不使用 transition，转圈时高度固定 */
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

/* 下拉中的箭头（未达阈值时朝下，达到阈值后翻转朝上） */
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

.upload-wenzi {
  font-family:
    -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei",
    "Helvetica Neue", Arial, sans-serif;
}

.cat-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 20rpx;
  background-color: #ffffff;
  border-radius: 28rpx;
  padding-top: 28rpx;
  padding-left: 24rpx;
  padding-right: 24rpx;
  padding-bottom: 24rpx;
  border: 3rpx solid #e0f7fa;
  transition: all 0.3s;
  width: calc(50% - 10rpx);
}

.cat-card--active {
  border-color: #0891b2;
  background-color: #ecfeff;
  box-shadow: 0 8rpx 32rpx rgba(8, 145, 178, 0.15);
}

.cat-card__label {
  font-size: 24rpx;
  font-weight: 600;
  line-height: 1.35;
  color: #0f172a;
}

.cat-card--active .cat-card__label {
  color: #0891b2;
}

/* 疾病分类选中状态标签 */
.cat-badge {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  font-size: 22rpx;
  font-weight: 600;
  padding: 6rpx 16rpx;
  border-radius: 16rpx;
  border: 2rpx solid #c0cdd8;
  background-color: #f0f4f8;
  /* color: #94a3b8; */
	color:#64748b;
  white-space: nowrap;
  flex-shrink: 0;
  align-self: flex-start;
}

.cat-badge--selected {
  background-color: #ecfeff;
  color: #0891b2;
  border-color: #bae6fd;
}

.modal-btns {
  display: flex;
  gap: 20rpx;
  margin-top: 28rpx;
}

.modal-btn-cancel {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  border-radius: 24rpx;
  font-size: 26rpx;
  font-weight: 500;
  background: #f1f5f9;
  color: #64748b;
  border: 2rpx solid #e2e8f0;
}

.modal-btn-cancel::after {
  border: none;
}

.modal-btn-confirm {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  border-radius: 24rpx;
  font-size: 26rpx;
  font-weight: 600;
  background: #0891b2;
  color: #ffffff;
}

.modal-btn-confirm::after {
  border: none;
}

.home-footer {
  padding: 28rpx;
  background-color: #ffffff;
  border-top: 2rpx solid #e0f7fa;
  display: flex;
  gap: 20rpx;
}

.btn-reselect {
  flex: 1;
  padding: 24rpx;
  border-radius: 28rpx;
  border: 3rpx solid #bae6fd;
  color: #0891b2;
  font-size: 26rpx;
  font-weight: 500;
  background-color: transparent;
  transition: all 0.15s ease;
  line-height: 1.2;
}

/* 禁用状态 */
.btn-reselect[disabled] {
  opacity: 0.5;
  background-color: #f1f5f9;
  border-color: #e2e8f0;
  color: #94a3b8;
}

.btn-analyze {
  flex: 2;
  padding: 24rpx;
  border-radius: 28rpx;
  background: #0891b2;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 1.2;
}

/* 禁用状态：使用 #0e7490 纯色背景 */
.btn-analyze[disabled] {
  opacity: 1 !important;
  background: #0e7490 !important;
  color: #ffffff !important;
}

.modal-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  padding: 40rpx;
}

.modal-box {
  width: 100%;
  background: #ffffff;
  border-radius: 32rpx;
  padding: 40rpx 32rpx;
}

.modal-title {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 20rpx;
  text-align: center;
}

.modal-desc {
  display: block;
  font-size: 26rpx;
  line-height: 1.6;
  color: #64748b;
  text-align: center;
  margin-bottom: 28rpx;
}

.modal-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  border-radius: 24rpx;
  font-size: 28rpx;
  font-weight: 600;
  background:  #0891b2;
  color: #ffffff;
}
</style>
