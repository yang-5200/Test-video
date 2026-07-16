<template>
  <view class="page-shell h-screen bg-[#f0fdff] flex flex-col overflow-hidden">
    <!-- 导航栏（不占位，内容区手动留出导航栏高度，避免占位符从 0 到实际高度时的闪现） -->
    <cu-nav-bar
      title-text="Personal Information"
      background="linear-gradient(135deg,#0891b2,#0e7490)"
      color="#ffffff"
      :is-back="true"
      :is-size="false"
    />

    <!-- 内容区（padding-top 留出状态栏 + 导航栏高度） -->
    <scroll-view
      scroll-y
      class="page-scroll flex-1 min-h-0 h-0 px-36 pb-36"
      :style="{ paddingTop: contentPaddingTop }"
    >
      <!-- 头像 -->
      <view class="flex flex-col items-center mb-48">
        <view
          class="size-160 rounded-full bg-[#e0f7fa] flex items-center justify-center mb-20 overflow-hidden"
        >
          <image
            :src="avatarUrl"
            mode="aspectFit"
            class="w100 h100 rounded-full"
          />
        </view>
        <text class="text-32 font-700 text-[#1e293b]">{{
          userInfo.accountName || "-"
        }}</text>
      </view>

      <!-- 基本信息 -->
      <view
        class="bg-white rounded-32 p-32 mb-32 shadow-[0_2rpx_6rpx_rgba(0,0,0,0.05)]"
      >
        <view
          class="flex flex-col gap-6 py-24 border-b-2 border-[#f1f5f9] last:border-b-0"
        >
          <text class="text-28 text-[#64748b]">Name</text>
          <view
            class="w-full h-88 border-2 border-[#e2e8f0] rounded-20 px-28 text-28 text-[#64748b] bg-[#f1f5f9] opacity-90 flex items-center"
          >
            {{ userInfo.realName || "--" }}
          </view>
        </view>
        <view class="flex flex-col gap-6 py-24 border-b-0">
          <text class="text-28 text-[#64748b]">Phone</text>
          <view
            class="w-full h-88 border-2 border-[#e2e8f0] rounded-20 px-28 text-28 text-[#64748b] bg-[#f1f5f9] opacity-90 flex items-center"
          >
            {{ userInfo.phone || "--" }}
          </view>
        </view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup>
import { computed } from "vue";
import { useUserStore } from "@/stores/user.js";
import { useSystemUtil } from "@/hooks/useSystemUtil.js";

const userStore = useUserStore();
const userInfo = userStore.userInfo || {};

/** 状态栏 + 导航栏高度（px），用于内容区 padding-top */
const { narBarHeight } = useSystemUtil();
const contentPaddingTop = computed(
  () => `${narBarHeight + uni.upx2px(36)}px`,
);

/** 头像 URL：优先使用后端返回的 avatar，无则用默认图片 */
const avatarUrl = computed(() => {
  const avatar = userInfo.avatar;
  if (!avatar) return "/static/images/personal-info/pi-avatar.png";
  return avatar;
});
</script>

<style scoped>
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
</style>
