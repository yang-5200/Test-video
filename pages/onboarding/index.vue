<template>
  <view
    class="min-h-screen bg-[#ecfeff] flex flex-col relative overflow-visible"
  >
    <!-- 跳过按钮 -->
    <view
      class="skip-btn fixed top-108 right-40 z-10 px-20 py-8 rounded-40 active:opacity-60 active:scale-95 transition-all"
      @click="goLogin"
    >
      <text class="text-df text-26 font-500 text-[#0891b2]">Skip</text>
    </view>

    <!-- 插图区域 -->
    <view class="flex-shrink-0 h-600 flex items-center justify-center mt-10">
      <image :src="currentStep.img" mode="aspectFit" class="w-320 h-320" />
    </view>

    <!-- 文案区域 -->
    <view class="px-56 pb-20">
      <text
        class="block uppercase text-df text-22 font-600 tracking-6 mb-12 text-[#0891b2]"
        >{{ currentStep.eyebrow }}</text
      >
      <text
        class="block text-primary-darker text-48 font-700 mb-20 leading-[1.25] text-[#164e63]"
        >{{ currentStep.title }}</text
      >
      <text class="block text-[#334155] text-26 leading-[1.65]">{{
        currentStep.desc
      }}</text>
    </view>

    <!-- 免责声明（仅最后一步显示） -->
    <view
      v-if="step === 3"
      class="mx-40 my-16 p-16 rounded-28 bg-[#fffbeb] border-2 border-[#fde68a] flex gap-16 items-start"
    >
      <image
        src="/static/images/onboard/disclaimer-icon.png"
        mode="aspectFit"
        class="w-28 h-28 flex-shrink-0 mt-2"
      />
      <text class="text-[#92400e] text-22 leading-[1.6]"
        >AI-assisted diagnostic results are for physician reference only and
        cannot replace professional medical judgment, clinical examination, or
        the physician's final diagnostic decision.</text
      >
    </view>

    <!-- 底部操作 -->
    <view class="px-40 pb-80 flex flex-col gap-24 mt-auto">
      <button
        class="btn-next w-full py-10 rounded-36 bg-df text-white text-30 font-600 border-none btn-reset"
        @click="nextStep"
      >
        {{ step < 3 ? "Next" : "Get Started" }}
      </button>
      <view class="flex justify-center gap-12">
        <view
          v-for="i in 4"
          :key="i"
          class="ob-dot rounded-full duration-300"
          :style="{
            width: step === i - 1 ? '40rpx' : '16rpx',
            height: '16rpx',
            backgroundColor:
              step === i - 1 ? '#0891b2' : 'rgba(8,145,178,0.25)',
          }"
          @click="step = i - 1"
        />
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from "vue";
import { toPath } from "@/common/utils/util.js";

const ONBOARDING_VIEWED_KEY = "onboarding_viewed";

const step = ref(0);

/** 当前步骤数据（图标用实际存在的illo资源） */
const currentStep = computed(() => {
  const steps = [
    {
      eyebrow: "AI Video-Assisted Diagnostic System",
      title: "Welcome to CARDIFACE",
      desc: "CARDIFACE leverages advanced AI technology to provide intelligent diagnostic assistance by analyzing patient videos, helping physicians make decisions more efficiently.",
      img: "/static/images/onboard/cardiface-logo.png",
    },
    {
      eyebrow: "Local Selection or Live Recording",
      title: "Upload Diagnostic Video",
      desc: "Select a pre-recorded video from your gallery, or use the camera for live recording. Supports MP4, MOV, and other mainstream formats. Recommended duration: 60-120 seconds.",
      img: "/static/images/onboard/Group 3.png",
    },
    {
      eyebrow: "Multi-Dimensional Deep Learning",
      title: "AI Intelligent Analysis",
      desc: "The system automatically validates video format, duration, and clarity across multiple dimensions, applies deep learning models for analysis, and displays progress and estimated time in real time.",
      img: "/static/images/onboard/illo-analyze.png",
    },
    {
      eyebrow: "Clear Presentation · Disclaimer",
      title: "Get Diagnostic Results",
      desc: 'Upon analysis completion, the system outputs a binary diagnostic result (Yes/No) with detailed explanations, always displaying an "AI for reference only" disclaimer.',
      img: "/static/images/onboard/illo-result.png",
    },
  ];
  return steps[step.value];
});

/** 下一步或完成 */
function nextStep() {
  if (step.value < 3) {
    step.value++;
  } else {
    goLogin();
  }
}

/** 跳转登录页，标记引导页已查看 */
function goLogin() {
  uni.setStorageSync(ONBOARDING_VIEWED_KEY, true);
  toPath({ path: "/pages/login/index", type: "redirectTo" });
}
</script>

<style>
/* uni-app button 默认边框重置，UnoCSS 无法表达伪元素 */
.btn-reset::after {
  border: none;
}

/* 下一步按钮点击反馈：缩小 + 变暗 */
.btn-next {
  transition:
    transform 0.15s,
    filter 0.15s;
}

.btn-next:active {
  transform: scale(0.97);
  filter: brightness(0.9);
}

/* 跳过按钮点击反馈 */
.skip-btn {
  transition:
    transform 0.15s,
    opacity 0.15s;
}

.skip-btn:active {
  transform: scale(0.93);
  opacity: 0.6;
}

/* 小圆点过渡动画（与纯英文版一致） */
.ob-dot {
  transition:
    width 0.3s ease,
    background-color 0.3s ease;
}
</style>
