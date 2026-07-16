<template>
	<view class="page-shell h-screen bg-[#f0fdff] flex flex-col overflow-hidden">
		<!-- 导航栏（沉浸式：fixed 定位，背景延伸至状态栏） -->
		<cu-nav-bar :title-text="isPrivacy ? 'Privacy Policy' : 'Terms of Service'"
			background="linear-gradient(135deg,#0891b2,#0e7490)" color="#ffffff" :is-back="true" :is-fixed="true" :is-size="true" />

		<!-- 条款内容 -->
		<scroll-view scroll-y class="page-scroll flex-1 min-h-0 h-0 p-40">
			<view class="bg-white rounded-32 p-40 shadow-[0_2rpx_6rpx_rgba(0,0,0,0.05)]">
				<!-- 加载状态 -->
				<view v-if="loading" class="flex items-center justify-center pt-200 pb-60">
					<view class="spin-sm" />
					<text class="ml-20 text-28 text-[#64748b]">Loading...</text>
				</view>

				<template v-else>
					<!-- HTML 格式内容用 cu-parser 渲染 -->
					<cu-parser v-if="isHtmlContent" :html="contentText" />
					<!-- 纯文本内容 -->
					<text v-else class="block text-24 text-[#475569] leading-[1.8] whitespace-pre-wrap word-break  min-h-screen">{{ contentText }}</text>
				</template>
			</view>
		</scroll-view>
	</view>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { http, urls } from '@/common/api/index.js'
import { useSystemUtil } from '@/hooks/useSystemUtil.js'

const { statusBarHeight } = useSystemUtil()
const isPrivacy = ref(false)
const loading = ref(true)
const contentText = ref('')
/** 是否为 HTML 格式内容 */
const isHtmlContent = ref(false)

onMounted(() => {
	const pages = getCurrentPages()
	const currentPage = pages[pages.length - 1]
	if (currentPage?.options?.type === 'privacy') {
		isPrivacy.value = true
	}
	fetchContent()
})

/** 调用接口获取服务条款/隐私政策内容 */
async function fetchContent() {
	loading.value = true
	try {
		const apiUrl = isPrivacy.value
			? urls.system.privacyPolicy
			: urls.system.termsOfService

		const res = await http.get(apiUrl)
		if (res?.success || res?.code === 200) {
			const result = res.result || {}
			const content = result.configValue || ''
			if (!content) {
				/* 接口返回成功但内容为空，只保留标题，内容区留白 */
				contentText.value = ''
				isHtmlContent.value = false
			} else {
				contentText.value = content
				/* 检测是否为 HTML 格式 */
				isHtmlContent.value = /<[a-zA-Z][\s\S]*>/i.test(content)
			}
		} else {
			/* 接口调用失败：只保留标题，内容区留白 */
			contentText.value = ''
			isHtmlContent.value = false
		}
	} catch (error) {
		/* 接口调用失败：只保留标题，内容区留白 */
		contentText.value = ''
		isHtmlContent.value = false
	} finally {
		loading.value = false
	}
}
</script>

<style scoped>
/* App：父级明确 100vh，避免 scroll-view 高度塌成 0 */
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

.word-break {
	word-break: break-word;
}
</style>
