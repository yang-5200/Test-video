<template>
	<view class="tab-bar">
		<up-tabbar :value="currentName" inactiveColor="#999999" :activeColor="activeColor" :border="false" z-index="99">
			<up-tabbar-item v-for="(item, index) in tabList" :name="item.name" :text="item.text"
				@click="onItemClick(item, index)" :key="index">
				<template #active-icon>
					<image class="w-50 h-50 mt-8" :src="item.selectedIconPath" mode="aspectFill"></image>
				</template>
				<template #inactive-icon>
					<image class="w-50 h-50 mt-8" :src="item.iconPath" mode="aspectFill"></image>
				</template>
			</up-tabbar-item>
		</up-tabbar>
	</view>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { toPath } from '@/common/utils/util.js';
import { useTabBar } from './useTabBar.js';

// 隐藏底部导航栏
useTabBar();

// 定义 props
const props = defineProps({
	currentName: {
		type: String,
		default: '',
	},
});

// 主题色
const activeColor = ref('#007AFF');

// 菜单列表
const tabList = reactive([
	{
		pagePath: '/pages/home/index',
		iconPath: '/static/tab/home.png',
		selectedIconPath: '/static/tab/home-active.png',
		text: 'Home',
		name: 'home',
	},
]);

/**
 * @description tabitem 点击事件
 * @param {Object} item - 点击的 tab 项
 * @param {Number} index - 索引
 */
const onItemClick = (item, index) => {
	toPath({
		path: item.pagePath,
		type: 'switchTab',
	});
};
</script>

<style>
.tab-bar :deep(.u-tabbar) {
	flex-grow: 0;
}
.tab-bar :deep(.u-tabbar .u-tabbar__content) {
	overflow: hidden;
	box-shadow: 0rpx -2rpx 2rpx 0rpx rgba(102, 102, 102, 0.1);
	border-radius: 0;
}
.tab-bar :deep(.u-tabbar .u-tabbar-item__text) {
	font-size: 20rpx;
}
</style>
