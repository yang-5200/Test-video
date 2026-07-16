<template>
	<view class="cu-notice-bar" :style="barStyle">
		<template v-if="widgets.includes('left-box')">
			<!-- 左侧图标插槽 -->
			<view class="left-icon" v-if="$slots.leftIcon">
				<slot name="leftIcon"></slot>
			</view>
			<!-- 默认左侧图标 -->
			<view class="left-icon" v-else-if="showLeftIcon">
				<text class="cuIcon-notificationfill"></text>
			</view>
		</template>
		
		<!-- 滚动内容区域 -->
		<view class="notice-content" :class="[direction]">
			<!-- 水平滚动（CSS动画实现无缝衔接） -->
			<view v-if="direction === 'horizontal'"
				class="horizontal-scroll"
				:style="animationStyle"
			>
				<view class="scroll-item"
					v-for="(item, index) in noticeList"
					:key="index"
					:style="itemStyle"
					@click="handleItemClick(item, index)"
				>
					{{item.text}}
				</view>
			</view>
			
			<!-- 垂直滚动 -->
			<swiper v-else
				class="vertical-scroll"
				:vertical="true"
				:autoplay="true"
				:interval="interval"
				:circular="true"
				:style="swiperStyle"
			>
				<swiper-item v-for="(item, index) in noticeList" :key="index"
					@click="handleItemClick(item, index)"
				>
					<view class="scroll-item" :style="itemStyle">
						<text class="text-hidden">{{item.text}}</text>
					</view>
				</swiper-item>
			</swiper>
		</view>
		
		<template v-if="widgets.includes('right-box')">
			<!-- 右侧图标插槽 -->
			<view class="right-icon" v-if="$slots.rightIcon">
				<slot name="rightIcon"></slot>
			</view>
			<!-- 默认右侧图标 -->
			<view class="right-icon" v-else-if="showRightIcon" @click="handleClose">
				<text class="cuIcon-right"></text>
			</view>
		</template>
		
	</view>
</template>

<script setup>
/**
 * 滚动通知组件
 * @description 支持水平和垂直方向的滚动通知，水平滚动使用纯 CSS @keyframes 实现无限循环
 * @property {Array} noticeList - 通知列表数据
 * @property {String} direction - 滚动方向，可选值：horizontal/vertical
 * @property {Number} speed - 滚动速度，单位px/s
 * @property {Number} interval - 滚动间隔时间，单位ms（仅垂直方向）
 * @property {Object} itemStyle - 滚动项样式
 * @property {Object} barStyle - 通知栏样式
 * @property {Boolean} showLeftIcon - 是否显示左侧默认图标
 * @property {Boolean} showRightIcon - 是否显示右侧默认图标
 * @event {Function} click - 点击通知项时触发
 * @event {Function} close - 点击关闭按钮时触发
 * @slot leftIcon - 自定义左侧图标
 * @slot rightIcon - 自定义右侧图标
 */

import { ref, computed, onMounted } from 'vue';
import { convertStyles } from '@/common/utils/styleHandleUtil.js';

const props = defineProps({
	widgets:{
		type: Array,
		default: () => ['left-box', 'right-box']
	},
	
	// 通知列表
	noticeList: {
		type: Array,
		default: () => []
	},
	// 滚动方向
	direction: {
		type: String,
		default: 'horizontal' // horizontal/vertical
	},
	// 滚动速度(px/s)
	speed: {
		type: Number,
		default: 50
	},
	// 滚动间隔时间(ms)
	interval: {
		type: Number,
		default: 3000
	},
	// 滚动项样式
	itemStyle: {
		type: Object,
		default: () => ({})
	},
	// 通知栏样式
	barStyle: {
		type: Object,
		default: () => ({})
	},
	// 是否显示左侧图标
	showLeftIcon: {
		type: Boolean,
		default: true
	},
	// 是否显示右侧图标
	showRightIcon: {
		type: Boolean,
		default: true
	}
});

const emits = defineEmits(['click', 'close']);

// 动画持续时间（秒），用于控制滚动速度
const animationDuration = ref('10s');
// 动画状态
const animationPlayState = ref('running');

// 通知栏样式
const barStyle = computed(() => {
	return convertStyles({
		background: '#FFFFFF',
		height: '80rpx',
		...props.barStyle
	});
});

// swiper样式
const swiperStyle = computed(() => {
	return convertStyles({
		height: '80rpx',
		...props.barStyle
	});
});

// 滚动项样式
const itemStyle = computed(() => {
	return convertStyles({
		fontSize: '28rpx',
		...props.itemStyle
	});
});

// 水平滚动动画样式（动态计算 duration）
const animationStyle = computed(() => ({
	animationDuration: animationDuration.value,
	animationPlayState: animationPlayState.value
}));

/**
 * 初始化水平滚动：测量内容宽度并计算动画时长
 */
async function initHorizontalScroll() {
	if (props.direction !== 'horizontal') return;
	
	// 延时等待 DOM 渲染完成
	await new Promise(resolve => setTimeout(resolve, 100));
	
	const query = uni.createSelectorQuery().in(getCurrentInstance());
	
	// 测量文字内容和容器宽度
	const textPromise = new Promise(resolve => {
		query.select('.horizontal-scroll').boundingClientRect(rect => {
			resolve(rect ? rect.width : 0);
		}).exec();
	});
	
	const textWidth = await textPromise;
	
	if (textWidth > 0) {
		// 动画时间 = 路程 / 速度（padding-left: 100% 让总路程 = 2倍文字宽度）
		// 所以duration = (textWidth * 2) / speed 秒
		const duration = (textWidth * 2) / props.speed;
		animationDuration.value = `${duration}s`;
		
		// 重启动画确保新 duration 生效
		animationPlayState.value = 'paused';
		setTimeout(() => {
			animationPlayState.value = 'running';
		}, 10);
	}
}

/**
 * 处理通知项点击
 */
function handleItemClick(item, index) {
	emits('click', { item, index });
}

/**
 * 处理关闭按钮点击
 */
function handleClose() {
	emits('close');
}

onMounted(() => {
	initHorizontalScroll();
});
</script>

<style lang="scss">
.cu-notice-bar {
	position: relative;
	display: flex;
	align-items: center;
	padding: 0 16rpx;
	overflow: hidden;
	
	.left-icon, .right-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60rpx;
		height: 100%;
		flex-shrink: 0;
	}
	
	.notice-content {
		flex: 1;
		overflow: hidden;
		height: 100%;
		
		&.horizontal {
			display: flex;
			align-items: center;
			.horizontal-scroll {
				/* 核心：padding-left 100% 让文字从容器右边缘开始显示，
				   配合 translate3d(-100%) 实现无缝循环 */
				padding-left: 100%;
				word-break: keep-all;
				white-space: nowrap;
				display: inline-flex;
				animation: cu-notice-loop 10s linear infinite both;
				
				.scroll-item {
					display: inline-block;
					padding: 0 20rpx;
					vertical-align: middle;
				}
			}
		}
		
		&.vertical {
			.vertical-scroll {
				height: 100%;
				.scroll-item {
					height: 100%;
					padding: 0 20rpx;
					display: flex;align-items: center;
				}
			}
		}
	}
}

/* 无缝水平滚动动画：从 padding-left 100% 的位置滚到 -100% */
@keyframes cu-notice-loop {
	0% {
		transform: translate3d(0, 0, 0);
	}
	100% {
		transform: translate3d(-100%, 0, 0);
	}
}
</style>
