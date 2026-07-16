<template>
  <view class="login-page">
    <!-- 头部渐变 -->
    <view class="login-header">
      <view class="login-logo-wrap">
        <image
          src="/static/images/login/login-logo.png"
          mode="aspectFit"
          class="login-logo-img"
        />
      </view>
      <text class="login-appname">CARDIFACE</text>
      <text class="login-appsub">Intelligent Diagnostic Assistance System</text>
    </view>

    <!-- 表单区域 -->
    <view class="login-form">
      <text class="login-h">Account Login</text>
      <text class="login-sh"
        >Sign in with your medical institution account</text
      >

      <!-- 错误提示 -->
      <view v-if="errorMsg" class="error-bar mt-20">
        <image
          src="/static/images/login/error.png"
          mode="scaleToFit"
          class="size-28"
        />
        <text class="error-text">{{ errorMsg }}</text>
      </view>

      <!-- 账号 -->
      <text class="field-label">Account</text>
      <view class="field-wrap" :class="{ 'field-wrap--focus': accountFocus }">
        <view class="field-icon-wrap">
          <image
            src="/static/images/login/user-icon.png"
            mode="aspectFit"
            class="size-36"
          />
        </view>
        <input
          v-model="account"
          class="field-input"
          type="text"
          placeholder="Please enter your account / Medical institution ID"
          placeholder-class="field-placeholder"
          @input="errorMsg = ''"
          @focus="accountFocus = true"
          @blur="accountFocus = false"
        />
      </view>

      <!-- 密码 -->
      <text class="field-label">Password</text>
      <view class="field-wrap" :class="{ 'field-wrap--focus': pwdFocus }">
        <view class="field-icon-wrap">
          <image
            src="/static/images/login/password-icon.png"
            mode="aspectFit"
            class="size-36"
          />
        </view>
        <input
          v-model="password"
          class="field-input"
          :password="!showPwd"
          placeholder="Enter password"
          placeholder-class="field-placeholder"
          @input="errorMsg = ''"
          @confirm="doLogin"
          @focus="pwdFocus = true"
          @blur="pwdFocus = false"
        />
        <view class="eye-btn" @click="showPwd = !showPwd">
          <!-- 睁眼图标（密码明文 visible） -->
          <image
            src="/static/images/login/eye_open.png"
            mode="scaleToFill"
            class="size-36"
            v-if="showPwd"
          />

          <!-- 闭眼图标（密码密文 hidden） -->
          <image
            src="/static/images/login/eye_closed.png"
            mode="scaleToFill"
            class="size-36"
            v-else
          />
        </view>
      </view>

      <!-- 登录按钮 - 加载时只显示spinner（模仿HTML原型） -->
      <button
        class="login-btn btn-reset"
        @click="doLogin"
        :disabled="isLoading"
      >
        <view v-if="isLoading" class="spin-sm" />
        <text v-else>Sign In</text>
      </button>
    </view>

    <!-- 底部协议 -->
    <view class="login-footer">
      <text class="login-footer-text">
        By using this system, you agree to the
        <text class="login-link" @click="goTerms('terms')">Terms of Service</text>
        and
        <text class="login-link" @click="goTerms('privacy')">Privacy Policy</text>
      </text>
    </view>

    <!-- 登录失败弹窗 -->
    <view v-if="showFailModal" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Login Failed</text>
        <text class="modal-desc"
          >The account or password you entered is incorrect. Please try
          again.</text
        >
        <button class="modal-btn btn-reset" @click="showFailModal = false">
          Try Again
        </button>
      </view>
    </view>

  </view>
</template>

<script setup>
import { ref } from "vue";
import { useUserStore } from "@/stores/user.js";
import { toPath } from "@/common/utils/util.js";
import { http, urls } from "@/common/api/index.js";

const userStore = useUserStore();

// ========== state ==========
const account = ref("");
const password = ref("");
const errorMsg = ref("");
const showPwd = ref(false);
const isLoading = ref(false);
const showFailModal = ref(false);

const accountFocus = ref(false);
const pwdFocus = ref(false);

// ========== login ==========
async function doLogin() {
  const acc = account.value.trim();
  const pwd = password.value.trim();

  // 校验
  if (!acc) {
    errorMsg.value = "Please enter your account";
    return;
  }

  if (!pwd) {
    errorMsg.value = "Please enter your password";
    return;
  }

  errorMsg.value = "";
  isLoading.value = true;

  try {
    const res = await http.post(urls.user.login, {
      accountName: acc,
      password: pwd,
    });

    // 成功
    if (res.code === 200) {
      userStore.loginSuccess(res.result || {});

      toPath({
        path: "/pages/home/index",
        type: "reLaunch",
      });
    } else {
      showFailModal.value = true;
    }
  } catch (e) {
    showFailModal.value = true;
  } finally {
    isLoading.value = false;
  }
}

// ========== 服务条款 & 隐私政策 ==========

/** 点击底部链接：跳转 terms 页面查看完整条款 */
function goTerms(type) {
  toPath({ path: "/pages/terms/index", query: { type } });
}
</script>

<style>
/* === 防页面跳动：固定全屏布局 === */
.login-page {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #ecfeff, #f0fdff);
  overflow: hidden;
}

/* === 头部 === */
.login-header {
  height: 600rpx;
  background: linear-gradient(135deg, #0891b2, #0e7490);
  border-radius: 0 0 80rpx 80rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding-top: 40rpx;
}

.login-logo-wrap {
  width: 300rpx;
  height: 300rpx;
  border-radius: 64rpx;
  background: rgba(255, 255, 255, 0.22);
  border: 3rpx solid rgba(255, 255, 255, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 28rpx;
  box-shadow: 0 16rpx 60rpx rgba(0, 0, 0, 0.12);
}

.login-logo-img {
  width: 260rpx;
  height: 260rpx;
}

.login-appname {
  color: #ffffff;
  font-size: 48rpx;
  font-weight: 700;
}

.login-appsub {
  color: rgba(255, 255, 255, 0.65);
  font-size: 24rpx;
  margin-top: 6rpx;
}

/* === 表单 === */
.login-form {
  flex: 1;
  padding: 80rpx 48rpx 0;
  overflow: hidden;
}

.login-h {
  display: block;
  color: #164e63;
  font-size: 40rpx;
  font-weight: 700;
  margin-bottom: 8rpx;
}

.login-sh {
  color: #64748b;
  font-size: 26rpx;
  margin-bottom: 44rpx;
}

.error-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  background: #fef2f2;
  border: 2rpx solid #fecaca;
  border-radius: 24rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 28rpx;
}

.error-text {
  font-size: 24rpx;
  color: #dc2626;
}

.field-label {
  display: block;
  color: #164e63;
  font-size: 26rpx;
  font-weight: 500;
  margin-bottom: 14rpx;
}

.field-wrap {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 0 28rpx;
  border-radius: 36rpx;
  border: 4rpx solid #bae6fd;
  background: #ffffff;
  margin-bottom: 28rpx;
  height: 88rpx;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.field-wrap--focus {
  border-color: #0891b2;
  box-shadow: 0 0 0 8rpx rgba(8, 145, 178, 0.1);
}

.field-icon-wrap {
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.field-input {
  flex: 1;
  height: 88rpx;
  font-size: 28rpx;
  color: #0f172a;
  background: transparent;
}

.field-placeholder {
  color: #94a3b8;
}

/* === 眼睛切换按钮 === */
.eye-btn {
  flex-shrink: 0;
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* === 登录按钮 === */
.login-btn {
  width: 100%;
  padding: 10rpx;
  border-radius: 36rpx;
  background: #0891b2;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 600;
  border: none;
  margin-top: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 88rpx;
  transition: all 0.15s;
}

/* 覆盖 uni-app button 默认 disabled 灰色样式，保持 #0e7490 背景 + 转圈 */
.login-btn[disabled] {
  opacity: 1 !important;
  background: #0e7490 !important;
  color: #ffffff !important;
}

/* === 小spinner（模仿HTML原型 .spin-sm） === */
.spin-sm {
  width: 32rpx;
  height: 32rpx;
  border: 4rpx solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spinSm 0.7s linear infinite;
}

@keyframes spinSm {
  to {
    transform: rotate(360deg);
  }
}


/* === 底部协议 === */
.login-footer {
  margin-top: auto;
  padding: 32rpx 48rpx 64rpx;
  background: #f0fdff;
  flex-shrink: 0;
}

.login-footer-text {
  display: block;
  color: #64748b;
  font-size: 22rpx;
  text-align: center;
  line-height: 1.7;
}

.login-link {
  color: #0891b2;
  font-weight: 500;
}

/* === 登录失败弹窗（模仿HTML原型） === */
.modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 200;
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
  margin-bottom: 40rpx;
}

.modal-btn {
  width: 100%;
  padding: 28rpx;
  border-radius: 28rpx;
  background: #0891b2;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  border: none;
}

/* uni-app button 默认边框重置 */
.btn-reset::after {
  border: none;
}
</style>
