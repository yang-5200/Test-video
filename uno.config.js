import { defineConfig } from 'unocss'
import presetWeapp from 'unocss-preset-weapp'
import { extractorAttributify, transformerClass } from 'unocss-preset-weapp/transformer'

const { presetWeappAttributify, transformerAttributify } = extractorAttributify()

/**
 * H5 端 rpx 尺寸统一方案
 *
 * 问题背景：
 *   - uni-app 框架编译 <style> 中的 rpx：Xrpx → (X/32)rem，html font-size = (screenWidth/750)*32 px
 *   - unocss-preset-weapp 内置转换：Xrpx → (X/4)rem（硬编码 /4 系数，无法配置）
 *   - 两者系数差 8 倍
 *
 * 解决方案：
 *   自定义 rules 输出 rpx 单位（与 preset 内置一致），
 *   通过 postprocess 钩子将最终 CSS 中的 rem 值从 /4 系数修正为 /32 系数（除以 8）。
 */

// 数字直接对应 rpx 值，由 postprocess 统一转 rem
const rpxDirectRules = [
  [/^m-(\d+)$/, ([, d]) => ({ margin: `${d}rpx` })],
  [/^mt-(\d+)$/, ([, d]) => ({ 'margin-top': `${d}rpx` })],
  [/^mb-(\d+)$/, ([, d]) => ({ 'margin-bottom': `${d}rpx` })],
  [/^ml-(\d+)$/, ([, d]) => ({ 'margin-left': `${d}rpx` })],
  [/^mr-(\d+)$/, ([, d]) => ({ 'margin-right': `${d}rpx` })],
  [/^mx-(\d+)$/, ([, d]) => ({ 'margin-left': `${d}rpx`, 'margin-right': `${d}rpx` })],
  [/^my-(\d+)$/, ([, d]) => ({ 'margin-top': `${d}rpx`, 'margin-bottom': `${d}rpx` })],
  [/^p-(\d+)$/, ([, d]) => ({ padding: `${d}rpx` })],
  [/^pt-(\d+)$/, ([, d]) => ({ 'padding-top': `${d}rpx` })],
  [/^pb-(\d+)$/, ([, d]) => ({ 'padding-bottom': `${d}rpx` })],
  [/^pl-(\d+)$/, ([, d]) => ({ 'padding-left': `${d}rpx` })],
  [/^pr-(\d+)$/, ([, d]) => ({ 'padding-right': `${d}rpx` })],
  [/^px-(\d+)$/, ([, d]) => ({ 'padding-left': `${d}rpx`, 'padding-right': `${d}rpx` })],
  [/^py-(\d+)$/, ([, d]) => ({ 'padding-top': `${d}rpx`, 'padding-bottom': `${d}rpx` })],
  [/^size-(\d+)$/, ([, d]) => ({ width: `${d}rpx`, height: `${d}rpx` })],
  [/^w-(\d+)$/, ([, d]) => ({ width: `${d}rpx` })],
  [/^h-(\d+)$/, ([, d]) => ({ height: `${d}rpx` })],
  [/^min-w-(\d+)$/, ([, d]) => ({ 'min-width': `${d}rpx` })],
  [/^max-w-(\d+)$/, ([, d]) => ({ 'max-width': `${d}rpx` })],
  [/^min-h-(\d+)$/, ([, d]) => ({ 'min-height': `${d}rpx` })],
  [/^max-h-(\d+)$/, ([, d]) => ({ 'max-height': `${d}rpx` })],
  [/^top-(\d+)$/, ([, d]) => ({ top: `${d}rpx` })],
  [/^right-(\d+)$/, ([, d]) => ({ right: `${d}rpx` })],
  [/^bottom-(\d+)$/, ([, d]) => ({ bottom: `${d}rpx` })],
  [/^left-(\d+)$/, ([, d]) => ({ left: `${d}rpx` })],
  [/^inset-(\d+)$/, ([, d]) => ({ top: `${d}rpx`, right: `${d}rpx`, bottom: `${d}rpx`, left: `${d}rpx` })],
  [/^gap-(\d+)$/, ([, d]) => ({ gap: `${d}rpx` })],
  [/^gap-x-(\d+)$/, ([, d]) => ({ 'column-gap': `${d}rpx` })],
  [/^gap-y-(\d+)$/, ([, d]) => ({ 'row-gap': `${d}rpx` })],
  [/^text-(\d+)$/, ([, d]) => ({ 'font-size': `${d}rpx` })],
  [/^leading-(\d+)$/, ([, d]) => ({ 'line-height': `${d}rpx` })],
  [/^tracking-(\d+)$/, ([, d]) => ({ 'letter-spacing': `${d}rpx` })],
  [/^rounded-(\d+)$/, ([, d]) => ({ 'border-radius': `${d}rpx` })],
  [/^rounded-t-(\d+)$/, ([, d]) => ({ 'border-top-left-radius': `${d}rpx`, 'border-top-right-radius': `${d}rpx` })],
  [/^rounded-b-(\d+)$/, ([, d]) => ({ 'border-bottom-left-radius': `${d}rpx`, 'border-bottom-right-radius': `${d}rpx` })],
  [/^rounded-l-(\d+)$/, ([, d]) => ({ 'border-top-left-radius': `${d}rpx`, 'border-bottom-left-radius': `${d}rpx` })],
  [/^rounded-r-(\d+)$/, ([, d]) => ({ 'border-top-right-radius': `${d}rpx`, 'border-bottom-right-radius': `${d}rpx` })],
  [/^border-(\d+)$/, ([, d]) => ({ 'border-width': `${d}rpx` })],
  [/^border-t-(\d+)$/, ([, d]) => ({ 'border-top-width': `${d}rpx` })],
  [/^border-b-(\d+)$/, ([, d]) => ({ 'border-bottom-width': `${d}rpx` })],
  [/^border-l-(\d+)$/, ([, d]) => ({ 'border-left-width': `${d}rpx` })],
  [/^border-r-(\d+)$/, ([, d]) => ({ 'border-right-width': `${d}rpx` })],
  [/^box-size-w-(\d+)$/, ([, n]) => ({ width: `${Number(n) * 2}rpx` })],
  [/^box-size-h-(\d+)$/, ([, n]) => ({ height: `${Number(n) * 2}rpx` })],
  [/^box-size-(\d+)$/, ([, n]) => ({ width: `${Number(n) * 2}rpx`, height: `${Number(n) * 2}rpx` })],
]

const legacyBorderRules = [
  ['border-top', { 'border-top': '1px solid var(--border-color)' }],
  ['border-right', { 'border-right': '1px solid var(--border-color)' }],
  ['border-bottom', { 'border-bottom': '1px solid var(--border-color)' }],
  ['border-left', { 'border-left': '1px solid var(--border-color)' }],
]

const legacyColorRules = [
  ['text-df-color', { color: 'var(--df-color)' }],
]

/* 文本行数截断（line-clamp-N 限制最多 N 行，超出显示省略号） */
const lineClampRules = [
  [/^line-clamp-(\d+)$/, ([, n]) => ({
    overflow: 'hidden',
    display: '-webkit-box',
    '-webkit-line-clamp': n,
    '-webkit-box-orient': 'vertical',
  })],
]

function rpxScale(max = 999) {
  return Object.fromEntries(
    Array.from({ length: max + 1 }, (_, i) => [String(i), `${i}rpx`]),
  )
}

const rpxTheme = rpxScale()

export default defineConfig({
  rules: [...rpxDirectRules, ...legacyBorderRules, ...legacyColorRules, ...lineClampRules],
  theme: {
    colors: {
      page: 'var(--page-color)',
      font: 'var(--font-color)',
      border: 'var(--border-color)',
      df: 'var(--df-color)',
      'primary-dark': 'var(--primary-dark-color)',
      'primary-darker': 'var(--primary-darker-color)',
      'bg-light': 'var(--bg-light-color)',
      'border-light': 'var(--border-light-color)',
      'text-muted': 'var(--text-muted-color)',
      'text-light': 'var(--text-light-color)',
      success: 'var(--success-color)',
      danger: 'var(--danger-color)',
      accent: 'var(--accent-color)',
      'nav-bar-bg': 'var(--cu-nav-bar-background)',
      'nav-bar-text': 'var(--cu-nav-bar-color)',
      white: '#ffffff',
      gray: '#bfbfbf',
    },
    spacing: rpxTheme,
    lineHeight: rpxTheme,
    letterSpacing: rpxTheme,
    borderRadius: rpxTheme,
    lineWidth: rpxTheme,
    ringWidth: rpxTheme,
  },
  presets: [
    presetWeapp(),
    presetWeappAttributify(),
  ],
  shortcuts: [
    {
      'border-base': 'border border-gray-500_10',
      center: 'flex justify-center items-center',
      'align-center': 'items-center',
      'align-start': 'items-start',
      'align-end': 'items-end',
      'flex-sub': 'flex-1',
      'flex-grow-1': 'grow',
      'flex-shrink-zero': 'shrink-0',
      w100: 'w-full',
      h100: 'h-full',
      'text-center': 'text-center',
      'text-bold': 'font-bold',
      'text-hidden': 'truncate',
      padding: 'p-30',
      'padding-lr': 'px-30',
      'padding-tb': 'py-30',
      'padding-top': 'pt-30',
      'padding-bottom': 'pb-30',
      'padding-sm': 'p-20',
      'margin-top': 'mt-30',
      'margin-top-xs': 'mt-10',
      'margin-top-lg': 'mt-40',
      'margin-bottom-xs': 'mb-10',
      'margin-left-xs': 'ml-10',
      'margin-right-xs': 'mr-10',
      'bg-df-color': 'bg-df',
      'text-xs': 'text-20',
      'text-sm': 'text-24',
      'text-df': 'text-28',
      'text-lg': 'text-32',
      'text-xl': 'text-36',
      'text-xxl': 'text-40',
      'text-xxxl': 'text-44',
      'radius-sm': 'rounded-16 overflow-hidden',
      'radius-df': 'rounded-24 overflow-hidden',
      round: 'rounded-full',
      'shadow-df': 'shadow-[0_0_15px_0_rgba(0,0,0,0.05)]',
      'display-ib': 'inline-block',
      'scroll-box-x': 'whitespace-nowrap',
    },
  ],
  transformers: [
    transformerAttributify(),
    transformerClass(),
  ],
})
