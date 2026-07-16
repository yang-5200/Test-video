<script setup>
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";

const content = ref("");
const pageTitle = ref("");

onLoad((options) => {
  const type = options.type;
  if (type === "privacy") {
    pageTitle.value = "Privacy Policy";
    getPrivacy();
  } else if (type === "terms") {
    pageTitle.value = "Terms of Service";
    getTerms();
  } else {
    pageTitle.value = "Agreement";
  }
});

function getPrivacy() {
  uni.request({
    url: "你的接口/privacy-policy",
    success(res) {
      content.value = res.data.result.configValue;
    },
    fail() {
      content.value = "Failed to load privacy policy.";
    },
  });
}

function getTerms() {
  uni.request({
    url: "你的接口/terms-of-service",
    success(res) {
      content.value = res.data.result.configValue;
    },
    fail() {
      content.value = "Failed to load terms of service.";
    },
  });
}
</script>

<template>
  <view class="page">
    <cu-nav-bar
      :title-text="pageTitle"
      background="linear-gradient(135deg,#0891b2,#0e7490)"
      color="#fff"
      :is-back="true"
    />
    <scroll-view scroll-y class="content">
      <view v-html="content"></view>
    </scroll-view>
  </view>
</template>

<style scoped>
.page {
  width: 100%;
  height: 100vh;
  background-color: #f5f7fa;
}
.content {
  padding: 30rpx;
  padding-bottom: 60rpx;
  height: calc(100vh - 100rpx);
}
</style>
