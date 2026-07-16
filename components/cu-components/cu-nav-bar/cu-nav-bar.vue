<template>
  <view :style="navStyle">
    <!-- 固定导航占位，替代 SCSS :before -->
    <view
      v-if="isFixed && isSize"
      class="w-full"
      :style="{ height: `${navBarHeight}px` }"
    />

    <view
      :id="navWrapId"
      class="w-full"
      :class="isFixed ? 'fixed left-0 top-0 z-98' : ''"
      :style="navWrapStyle"
    >
      <view
        v-if="bgMode === 'image'"
        class="absolute left-0 top-0 w-full h-full z-[-1]"
        :style="navBgImgStyle"
      />

      <view
        class="relative flex justify-between h-[var(--nav-center-height)]"
        :class="alignMode === 'center' ? 'nav-box-center' : 'nav-box-left'"
      >
        <view class="flex-shrink-0 flex h-full" :class="alignMode === 'center' ? 'nav-side-left' : ''">
          <view v-if="isBack" class="flex">
            <view
              v-if="pagesLength > 1"
              class="flex items-center justify-center text-32 size-[var(--nav-center-height)]"
              @click="backBtnClick"
            >
              <text class="cuIcon-back" />
            </view>
            <view
              v-else
              class="flex items-center justify-center text-40 size-[var(--nav-center-height)]"
              @click="toHome"
            >
              <text class="cu-icon-home" />
            </view>
          </view>
          <slot name="left" />
        </view>

        <view
          class="flex-1 flex items-center text-32 truncate h-full"
          :class="alignMode === 'center' ? 'nav-center-box' : 'nav-center-left'"
        >
          <slot v-if="$slots.center" name="center" />
          <view v-else class="font-bold truncate text-32">
            {{ titleText }}
          </view>
        </view>

        <!-- #ifdef APP || H5 -->
        <view class="flex-shrink-0 flex h-full" :class="alignMode === 'center' ? 'nav-side-right' : ''">
          <slot name="right" />
        </view>
        <!-- #endif -->
      </view>

      <view><slot name="bottom" /></view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted, getCurrentInstance } from 'vue'
import { CuNavBarBackground, CuNavBarColor, CuNavBarHeight, DfColor } from '@/common/style/variables.js'
import { toPath, back, getDataType } from '@/common/utils/util.js'
import { HOME_PAGE_PATH } from '@/common/config.js'
import { convertStyles } from '@/common/utils/styleHandleUtil.js'
import { useSystemUtil } from '@/hooks/useSystemUtil.js'

const { statusBarHeight } = useSystemUtil()

const props = defineProps({
  /** 导航栏标题 */
  titleText: { type: String, default: '' },
  /** 导航内容区高度（rpx） */
  centerHeight: { type: Number, default: CuNavBarHeight },
  /** 背景色 */
  background: { type: String, default: CuNavBarBackground || DfColor },
  /** 背景模式：color | image */
  bgMode: { type: String, default: 'color' },
  /** 背景图模式下的 wrap 附加样式 */
  cuNavWrapStyle: { type: Object, default: () => ({}) },
  /** 文字颜色 */
  color: { type: String, default: CuNavBarColor || '#333333' },
  /** 水平对齐：center | left */
  alignMode: {
    type: String,
    default: 'center',
  },
  /** 是否 fixed 顶部 */
  isFixed: { type: Boolean, default: true },
  /** fixed 时是否占位 */
  isSize: { type: Boolean, default: true },
  /** center 模式下中间区域宽度（px） */
  centerWdith: { type: Number, default: uni.upx2px(750 - 88 * 2) },
  /** 是否显示返回/首页按钮 */
  isBack: { type: Boolean, default: true },
  /** nav-wrap 节点 id */
  navWrapId: {
    type: String,
    default: () => `nav-wrap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  },
  /** 附加 class */
  cuNavClass: { type: Array, default: () => [] },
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
  `--nav-center-wdith:${props.centerWdith}px`,
  `--menu-button-width:${menuButtonInfo.value.width}px`,
].join(';'))

const navWrapStyle = computed(() => {
  const styles = [`color:${props.color}`, `padding-top:${statusBarHeight}px`]
  if (props.bgMode === 'color') {
    styles.push(`background:${props.background}`)
  }
  return styles.join(';')
})

const navBgImgStyle = computed(() =>
  convertStyles({
    background: 'url(/static/nav-bg.png) no-repeat',
    backgroundSize: '100% 100%',
    ...props.cuNavWrapStyle,
  }),
)

const menuButtonInfo = ref({ width: 0 })

// #ifdef MP-WEIXIN
const menuButtonRectInfo = uni.getMenuButtonBoundingClientRect()
menuButtonInfo.value = {
  width: menuButtonRectInfo.width + uni.upx2px(60),
}
// #endif

const pagesLength = computed(() => getCurrentPages().length)

onMounted(() => {
  getNavWrapRect()
})

/** 测量 nav-wrap 高度，用于占位与 CSS 变量 */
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
/* 居中布局依赖 CSS 变量，UnoCSS 无法表达，保留最小样式 */
.nav-box-center .nav-center-box {
  justify-content: center;
  width: var(--nav-center-wdith);
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
}

.nav-box-center .nav-side-left {
  position: absolute;
  left: 0;
  bottom: 0;
  z-index: 9;
}

.nav-box-center .nav-side-right {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 9;
}

/* #ifdef MP */
.nav-box-left .nav-center-left {
  padding-right: var(--menu-button-width);
}
/* #endif */
</style>
