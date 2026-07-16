<!--
  首页（Tab 页）
-->
<template>
  <view class="p-4">
    <text class="text-xl font-bold">AI-Assisted Screening</text>
    <text class="mt-2 block">Welcome to CARDIFACE</text>
  </view>

  <tab-bar current-name="home" />
</template>

<script setup>
import tabBar from '../components/tab-bar/tab-bar.vue'
</script>
