<template>
    <view :style="navStyle">
        <!-- 占位区域 -->
        <view v-if="isFixed && isSize" class="w-full" :style="{ height: `${navBarHeight}px` }" />

        <!-- 导航栏主体 -->
        <view :id="navWrapId" class="w-full" :class="isFixed ? 'fixed left-0 top-0 z-98' : ''" :style="navWrapStyle">
            <view class="relative flex justify-between h-[var(--nav-center-height)]">
                <!-- 左侧区域 -->
                <view class="flex-shrink-0 flex h-full items-center">
                    <view v-if="isBack" class="flex">
                        <view v-if="pagesLength > 1"
                            class="flex items-center justify-center text-32 size-[var(--nav-center-height)]"
                            @click="backBtnClick">
                            <text class="cuIcon-back" />
                        </view>
                        <view v-else class="flex items-center justify-center text-40 size-[var(--nav-center-height)]"
                            @click="toHome">
                            <text class="cu-icon-home" />
                        </view>
                    </view>
                    <slot name="left" />
                </view>

                <!-- 中间区域 -->
                <view class="flex-1 flex items-center text-32 truncate h-full"
                    :class="alignMode === 'center' ? 'nav-center-box' : 'nav-center-left'">
                    <slot v-if="$slots.center" name="center" />
                    <view v-else class="font-bold truncate text-32">
                        {{ titleText }}
                    </view>
                </view>

                <!-- 右侧区域 -->
                <view class="flex-shrink-0 flex h-full items-center">
                    <slot name="right" />
                </view>
            </view>

            <!-- 底部插槽 -->
            <view>
                <slot name="bottom" />
            </view>
        </view>
    </view>
</template>

<script setup>
import { ref, computed, onMounted, getCurrentInstance } from 'vue'
import { toPath, back, getDataType } from '@/common/utils/util.js'
import { HOME_PAGE_PATH } from '@/common/config.js'
import { useSystemUtil } from '@/hooks/useSystemUtil.js'

const { statusBarHeight } = useSystemUtil()

const props = defineProps({
    /** 导航栏标题 */
    titleText: { type: String, default: '' },
    /** 导航内容区高度（rpx） */
    centerHeight: { type: Number, default: 88 },
    /** 背景色或渐变，如：linear-gradient(135deg,#0891b2,#0e7490) 或 #0891b2 */
    background: { type: String, default: 'linear-gradient(135deg,#0891b2,#0e7490)' },
    /** 文字颜色 */
    color: { type: String, default: '#ffffff' },
    /** 水平对齐：center | left */
    alignMode: {
        type: String,
        default: 'center',
    },
    /** 是否 fixed 顶部 */
    isFixed: { type: Boolean, default: true },
    /** fixed 时是否占位 */
    isSize: { type: Boolean, default: true },
    /** 是否显示返回/首页按钮 */
    isBack: { type: Boolean, default: true },
    /** nav-wrap 节点 id */
    navWrapId: {
        type: String,
        default: () => `nav-wrap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    },
    /** 返回前回调，返回 false 则阻止返回 */
    backBeforeFun: { type: [String, Function], default: '' },
})

const navWrapHeight = ref(0)
const instance = getCurrentInstance()

const navBarHeight = computed(() => navWrapHeight.value)

const navStyle = computed(() => [
    `--status-bar-height:${statusBarHeight}px`,
    `--nav-center-height:${uni.upx2px(props.centerHeight)}px`,
    `--nav-height:${navBarHeight.value}px`,
].join(';'))

const navWrapStyle = computed(() => {
    const styles = [
        `color:${props.color}`,
        `padding-top:${statusBarHeight}px`,
        `background:${props.background}`,
    ]
    return styles.join(';')
})

const pagesLength = computed(() => getCurrentPages().length)

onMounted(() => {
    getNavWrapRect()
})

/** 测量 nav-wrap 高度 */
function getNavWrapRect() {
    uni
        .createSelectorQuery()
        .in(instance.proxy)
        .select(`#${props.navWrapId}`)
        .fields({ size: true }, (res) => {
            if (!res) return
            navWrapHeight.value = res.height
        })
        .exec()
}

function toHome() {
    toPath({ path: HOME_PAGE_PATH, type: 'reLaunch' })
}

async function backBtnClick() {
    if (getDataType(props.backBeforeFun) === 'function' && !(await props.backBeforeFun())) return
    back()
}
</script>

<style>
/* 居中布局依赖 CSS 变量 */
.nav-center-box {
    justify-content: center;
    position: absolute;
    bottom: 0;
    left: 50%;
    transform: translateX(-50%);
}
</style>
