<template>
	<view
		class="min-h-screen bg-[linear-gradient(160deg,#0891b2_0%,#0e7490_60%,#164e63_100%)] flex flex-col items-center justify-center relative overflow-hidden"
		@click="goNext">
		<view class="absolute -top-120 -right-120 size-400 rounded-full bg-[rgba(255,255,255,0.05)]" />
		<view class="absolute -bottom-80 -left-100 size-320 rounded-full bg-[rgba(255,255,255,0.05)]" />
		<view class="w-440 h-440 flex items-center justify-center mb-36 relative z-1">
			<image src="/static/images/login/login-logo.png" mode="aspectFit" class="w-388 h-388" />
		</view>
		<text class="text-white text-56 font-800 tracking-4 relative z-1">CARDIFACE</text>
		<text class="text-[rgba(255,255,255,0.85)] text-28 font-500 tracking-12 mt-12 relative z-1">AI-Assisted Diagnosis</text>
		<text class="absolute bottom-140 text-[rgba(255,255,255,0.45)] text-22 tracking-2">AI-Powered · Precision Screening · Health Guardian</text>
		<view class="absolute bottom-76 flex gap-12">
			<view class="splash-dot w-12 h-12 rounded-full bg-[rgba(255,255,255,0.6)]" />
			<view class="splash-dot delay1 w-12 h-12 rounded-full bg-[rgba(255,255,255,0.6)]" />
			<view class="splash-dot delay2 w-12 h-12 rounded-full bg-[rgba(255,255,255,0.6)]" />
		</view>
	</view>
</template>

<script setup>
import { onMounted } from 'vue'
import { useUserStore } from '@/stores/user.js'
import { toPath } from '@/common/utils/util.js'

const ONBOARDING_VIEWED_KEY = 'onboarding_viewed'

/** 根据登录状态和引导页查看状态决定跳转目标 */
function goNext() {
	const userStore = useUserStore()

	/* 已登录 → 直接跳首页 */
	if (userStore.isLogin && userStore.token) {
		toPath({ path: '/pages/home/index', type: 'reLaunch' })
		return
	}

	/* 未登录但已看过引导页 → 跳登录页 */
	if (uni.getStorageSync(ONBOARDING_VIEWED_KEY)) {
		toPath({ path: '/pages/login/index', type: 'redirectTo' })
		return
	}

	/* 首次安装，未看过引导页 → 跳引导页 */
	toPath({ path: '/pages/onboarding/index', type: 'redirectTo' })
}

onMounted(() => {
	// 2.5秒后自动跳转
	setTimeout(() => {
		goNext()
	}, 2500)
})
</script>

<style scoped>
.splash-dot {
	animation: dotBounce 1s ease-in-out infinite;
}

.delay1 {
	animation-delay: 0.15s;
}

.delay2 {
	animation-delay: 0.3s;
}

@keyframes dotBounce {

	0%,
	80%,
	100% {
		transform: scale(0.6);
		opacity: 0.4;
	}

	40% {
		transform: scale(1);
		opacity: 1;
	}
}
</style>
