<template>
	<view class="page-shell h-screen bg-[#f0fdff] flex flex-col overflow-hidden">
		<!-- 导航栏（沉浸式：背景延伸至状态栏区域） -->
		<cu-nav-bar title-text="Terms of Service" background="linear-gradient(135deg,#0891b2,#0e7490)" color="#ffffff"
			:is-back="true" :is-fixed="true" :is-size="true" />

		<!-- 内容区域 -->
		<scroll-view scroll-y class="page-scroll flex-1 min-h-0 h-0 p-40">
			<view class="bg-white rounded-32 p-40 shadow-[0_2rpx_6rpx_rgba(0,0,0,0.05)]">
				<!-- 加载状态 -->
				<view v-if="loading" class="flex items-center justify-center py-60">
					<view class="spin-sm" />
					<text class="ml-20 text-28 text-[#64748b]">Loading...</text>
				</view>

				<!-- 加载失败状态 -->
				<view v-else-if="error" class="flex flex-col items-center justify-center py-80">
					<text class="text-28 text-[#64748b]">Failed to load, please try again later</text>
					<button class="mt-32 retry-btn" @click="fetchContent">Retry</button>
				</view>

				<!-- 正常内容：使用 rich-text 渲染 HTML -->
				<rich-text v-else :nodes="contentHtml" />
			</view>
		</scroll-view>
	</view>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { http, urls } from '@/common/api/index.js'

/** 加载状态 */
const loading = ref(true)
/** 错误状态 */
const error = ref(false)
/** HTML 内容 */
const contentHtml = ref('')

/** 页面加载时调用接口获取内容 */
onMounted(() => {
	fetchContent()
})

/** 调用接口获取服务协议内容 */
async function fetchContent() {
	loading.value = true
	error.value = false
	try {
		const res = await http.get(urls.system.termsOfService)
		// 判断接口成功：success === true 或 code === 200
		if (res?.success === true || res?.code === 200) {
			const result = res.result || {}
			const content = result.configValue || ''
			if (!content) {
				// 接口返回成功但内容为空，显示空提示
				contentHtml.value = '<p style="color:#64748b;text-align:center;">No content available</p>'
			} else {
				contentHtml.value = content
			}
		} else {
			// 接口返回失败状态
			throw new Error('API error')
		}
	} catch (e) {
		error.value = true
		contentHtml.value = ''
	} finally {
		loading.value = false
	}
}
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

/* 小型加载动画 */
.spin-sm {
	width: 32rpx;
	height: 32rpx;
	border: 4rpx solid rgba(8, 145, 178, 0.2);
	border-top-color: #0891b2;
	border-radius: 50%;
	animation: spinSm 0.7s linear infinite;
}

@keyframes spinSm {
	to {
		transform: rotate(360deg);
	}
}

/* 重试按钮 */
.retry-btn {
	padding: 16rpx 48rpx;
	background-color: #0891b2;
	color: #ffffff;
	border-radius: 32rpx;
	font-size: 28rpx;
	border: none;
}

.retry-btn:active {
	background-color: #0e7490;
}
</style>
