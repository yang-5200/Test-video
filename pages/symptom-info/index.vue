<template>
  <view class="page-shell h-screen bg-[#f0fdff] flex flex-col overflow-hidden">
    <!-- 导航栏 -->
    <cu-nav-bar
      title-text="Symptom Description"
      background="#ffffff"
      color="#164e63"
      :is-back="true"
    />

    <!-- 副标题 -->
    <view class="px-32 py-16 bg-white border-b-2 border-[#e0f7fa] text-center">
      <text class="text-[#0891b2] text-22"
        >Please fill in the patient's symptoms</text
      >
    </view>

    <!-- 内容区（底部留出按钮空间） -->
    <scroll-view scroll-y class="page-scroll flex-1 min-h-0 h-0 pb-180">
      <view class="p-32 flex flex-col gap-20">
        <!-- 已选分类 -->
        <view class="bg-white rounded-32 p-28 border-2 border-[#e0f7fa]">
          <view class="flex justify-between items-center">
            <text class="text-26 text-[#64748b]">Selected Category</text>
            <text class="text-26 font-600 text-[#0891b2]">{{ catLabel }}</text>
          </view>
        </view>

        <!-- Feature 1 ~ 8 -->
        <view
          v-for="(feature, i) in features"
          :key="i"
          class="bg-white rounded-32 p-28 border-2 border-[#e0f7fa]"
        >
          <text class="block text-26 font-600 text-[#164e63] mb-20"
            >Feature {{ i + 1 }}:</text
          >
          <textarea
            v-model="features[i]"
            :placeholder="`Describe the ${ordinals[i]} feature...`"
            class="symptom-textarea"
            @focus="onFocus(i)"
            @blur="onBlur(i)"
            :style="{
              borderColor: focusIdx === i ? '#0891b2' : '#e0f7fa',
              background: focusIdx === i ? '#fff' : '#f8fafc',
            }"
          />
        </view>
      </view>
    </scroll-view>

    <!-- 底部固定按钮 -->
    <cu-page-footer :is-fixed="true">
      <view class="p-28 mb-16">
        <button
          class="bg-[#0891b2] btn-reset text-30 text-white font-600 b-0 mx-30 radius-df"
          @click="handleContinue"
        >
          Continue to Upload
        </button>
      </view>
    </cu-page-footer>
  </view>
</template>

<script setup>
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { toPath } from "@/common/utils/util.js";

const catLabel = ref("Others");
const catId = ref("other");
const features = ref(["", "", "", "", "", "", "", ""]);
const focusIdx = ref(-1);

const ordinals = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
];

onLoad((opts = {}) => {
  if (opts.catId) catId.value = opts.catId;
  if (opts.catLabel) {
    try {
      catLabel.value = decodeURIComponent(opts.catLabel);
    } catch {
      catLabel.value = opts.catLabel;
    }
  }
});

function onFocus(i) {
  focusIdx.value = i;
}

function onBlur(i) {
  if (focusIdx.value === i) focusIdx.value = -1;
}

/** 继续上传，返回首页并带上分类信息 */
function handleContinue() {
  const filledFeatures = features.value.filter((f) => f.trim());
  // 将症状信息传回首页
  uni.$emit("symptom-submitted", {
    catId: catId.value,
    catLabel: catLabel.value,
    features: filledFeatures,
  });
  // 跳回首页
  const pages = getCurrentPages();
  if (pages.length >= 2) {
    uni.navigateBack();
  } else {
    toPath({ path: "/pages/home/index", type: "reLaunch" });
  }
}
</script>

<style>
.page-shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.page-scroll {
  flex: 1;
  min-height: 0;
  height: 0;
}

.symptom-textarea {
  width: 100%;
  min-height: 120rpx;
  border: 3rpx solid #e0f7fa;
  border-radius: 24rpx;
  padding: 20rpx 24rpx;
  font-size: 26rpx;
  color: #0f172a;
  background: #f8fafc;
  transition:
    border-color 0.2s,
    background 0.2s;
  font-family: inherit;
  box-sizing: border-box;
}

/* .continue-btn {
  width: 100%;
  padding: 28rpx;
  background: #0891b2;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 600;
  border: none;
} */

.btn-reset::after {
  border: none;
}
</style>
