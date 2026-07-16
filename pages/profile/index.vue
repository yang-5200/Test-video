<template>
  <view class="min-h-screen bg-[#f0fdff] flex flex-col">
    <!-- 沉浸式导航栏：使用组件自带返回图标，无标题 -->
    <cu-nav-bar
      title-text=""
      :background="navbarImmerse.navBar.backgroundColor || 'transparent'"
      color="#ffffff"
      :is-back="true"
      :is-size="false"
    />

    <!-- 头部渐变背景区域：padding-top 留出状态栏+导航栏高度 -->
    <view
      class="relative overflow-hidden bg-[linear-gradient(135deg,#0891b2,#0e7490)] px-36 pb-48"
      style="padding-top: calc(var(--status-bar-height, 44px) + 88rpx + 20rpx)"
    >
      <view
        class="absolute -top-80 -right-80 size-280 rounded-full bg-[rgba(255,255,255,0.06)]"
      />
      <view
        class="absolute -bottom-40 right-100 size-160 rounded-full bg-[rgba(255,255,255,0.08)]"
      />
      <view class="flex flex-col items-center relative z-1 pt-32">
        <view
          class="size-160 rounded-full bg-[rgba(255,255,255,0.25)] border-5 border-[rgba(255,255,255,0.4)] flex items-center justify-center mb-24 overflow-hidden"
        >
          <image
            :src="avatarUrl"
            mode="aspectFit"
            class="w100 h100 rounded-full"
          />
        </view>
        <text class="text-white text-40 font-700">Profile</text>
      </view>
    </view>

    <!-- 内容区域 -->
    <view class="p-32 px-28 pb-24">
      <!-- 账号设置 -->
      <view class="bg-white rounded-36 p-28 border-2 border-[#e0f7fa] mb-20">
        <view
          class="flex items-center gap-12 text-[#164e63] text-26 font-600 mb-24"
        >
          <image
            src="/static/images/profile/account-settings.png"
            mode="aspectFit"
            class="w-28 h-28"
          />
          <text>Account Settings</text>
        </view>

        <!-- 编辑个人信息 -->
        <view
          class="flex items-center gap-24 py-20 border-b-2 border-[#f0f9ff] last:border-b-0"
          @click="toPersonalInfo"
        >
          <view
            class="size-72 rounded-20 flex items-center justify-center flex-shrink-0"
            style="background-color: #ecfeff"
          >
            <image
              src="/static/images/profile/edit-personal.png"
              mode="aspectFit"
              class="size-36"
            />
          </view>
          <view class="flex-1 min-w-0">
            <text class="block text-[#0f172a] text-26 font-500 mb-1"
              >Personal Information</text
            >
            <text class="block text-[#94a3b8] text-22"
              >Name, phone, and more</text
            >
          </view>
          <view class="ml-auto">
            <image
              src="/static/images/profile/arrow-right.png"
              mode="aspectFit"
              class="size-28"
            />
          </view>
        </view>

        <!-- 分析历史 -->
        <view
          class="flex items-center gap-24 py-20 border-b-2 border-[#f0f9ff] last:border-b-0"
          @click="toHistory"
        >
          <view
            class="size-72 rounded-20 flex items-center justify-center flex-shrink-0"
            style="background-color: #fffbeb"
          >
            <image
              src="/static/images/profile/history-icon.png"
              mode="aspectFit"
              class="w100 h100"
            />
          </view>
          <view class="flex-1 min-w-0">
            <text class="block text-[#0f172a] text-26 font-500 mb-1"
              >Analysis History</text
            >
            <text class="block text-[#94a3b8] text-22"
              >View past screening records</text
            >
          </view>
          <view class="ml-auto">
            <image
              src="/static/images/profile/arrow-right.png"
              mode="aspectFit"
              class="w-28 h-28"
            />
          </view>
        </view>

        <!-- 语言设置（已隐藏）-->
        <!-- <view class="flex items-center gap-24 py-20 border-b-2 border-[#f0f9ff] last:border-b-0"
				@click="toLanguage">
				<view class="size-72 rounded-20 flex items-center justify-center flex-shrink-0"
					style="background-color: #ecfeff">
					<image src="/static/images/profile/account-settings.png" mode="aspectFit" class="w-36 h-36" />
				</view>
				<view class="flex-1 min-w-0">
					<text class="block text-[#0f172a] text-26 font-500 mb-1">Language Settings</text>
					<text class="block text-[#94a3b8] text-22">Switch display language</text>
				</view>
				<view class="ml-auto">
					<image src="/static/images/profile/arrow-right.png" mode="aspectFit" class="w-28 h-28" />
				</view>
			</view> -->
      </view>

      <!-- 退出登录 -->
      <button
        class="w-full py-10 rounded-36 bg-[#fef2f2] text-[#dc2626] text-30 font-600 border-none mt-16 btn-reset"
        @click="handleLogOut"
      >
        Log Out
      </button>
    </view>
    <!-- 退出登录确认弹窗（模仿HTML原型） -->
    <view v-if="showLogoutModal" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Confirm Logout</text>
        <text class="modal-desc">Are you sure you want to log out?</text>
        <view class="flex gap-20 mt-40">
          <button
            class="flex-1 py-16 rounded-28 border-3 border-[#bae6fd] bg-transparent text-[#0891b2] text-28 font-500"
            @click="showLogoutModal = false"
          >
            Cancel
          </button>
          <button
            class="flex-1 py-16 rounded-28 bg-[#dc2626] text-white text-28 font-600 border-none"
            @click="confirmLogout"
          >
            Log Out
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from "vue";
import { useUserStore } from "@/stores/user.js";
import { toPath } from "@/common/utils/util.js";
import { http, urls } from "@/common/api/index.js";
import { useNavbarImmerse } from "@/hooks/useNavbarImmerse.js";
import { UploadCache } from "@/common/utils/uploadVideo.js";

const userStore = useUserStore();
const showLogoutModal = ref(false);

/** 头像 URL：优先使用后端返回的 avatar，无则用默认图片 */
const avatarUrl = computed(() => {
  const avatar = userStore.userInfo?.avatar;
  if (!avatar) return "/static/images/profile/profile.png";
  return avatar;
});

/** 沉浸式导航栏，白色背景从顶部渐入，高度约200 */
const { navbarImmerse } = useNavbarImmerse({ rgb: "8, 145, 178", height: 200 });

/** 跳转个人信息页 */
function toPersonalInfo() {
  toPath("/pages/personal-info/index");
}

/** 跳转分析历史页 */
function toHistory() {
  toPath("/pages/history/index");
}

/** 跳转语言设置页 */
// function toLanguage() {
//   toPath("/pages/language/index");
// }

/** 退出登录 - 弹出确认弹窗 */
function handleLogOut() {
  showLogoutModal.value = true;
}

/** 确认退出登录：先调用后端退出接口，再清除本地状态 */
async function confirmLogout() {
  showLogoutModal.value = false;
  try {
    /* 调用后端退出登录接口 */
    await http.post(urls.user.logout);
  } catch (error) {
    console.error("[profile] logout api error:", error);
  }
  /* 无论接口成功失败，都清除本地状态并跳转登录页 */
  userStore.setUserInfo({}, false);
  /* 清除视频上传缓存，避免切换账号后恢复到上一个用户的上传任务 */
  UploadCache.clearAll();
  toPath({ path: "/pages/login/index", type: "reLaunch" });
}
</script>

<style>
/* uni-app button 默认边框重置，UnoCSS 无法表达伪元素 */
.btn-reset::after {
  border: none;
}

/* === 退出登录确认弹窗（模仿HTML原型） === */
.modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
}

.modal-box {
  background: #ffffff;
  border-radius: 48rpx;
  padding: 56rpx 48rpx;
  width: 100%;
  max-width: 640rpx;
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
  margin-bottom: 8rpx;
}
</style>
