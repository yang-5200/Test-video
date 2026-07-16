<template>
	<view class="min-h-screen bg-[#f0fdff] flex flex-col">
		<!-- 导航栏 -->
		<cu-nav-bar title-text="Language Settings" background="linear-gradient(135deg,#0891b2,#0e7490)"
			color="#ffffff" :is-back="true" />

		<!-- 语言列表 -->
		<view class="p-32 px-28">
			<view class="bg-white rounded-36 p-28 border-2 border-[#e0f7fa]">
				<text class="block text-[#94a3b8] text-26 text-center py-40">
					Language switching has been disabled. The app now uses English only.
				</text>
			</view>
		</view>
	</view>
</template>

<script setup>
</script>
