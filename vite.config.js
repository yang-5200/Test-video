import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

// HBuilderX 的 esbuild 用 require 加载 vite.config.js，
// unocss 是 ESM-only 包，不能通过 esbuild 的 require 加载。
// 用 createRequire + file:// URL 绕过 esbuild 的依赖扫描。
// 模块名拼接为变量，防止 esbuild 静态分析到 import 语句。
const _require = createRequire(import.meta.url)
const _unocssPkg = 'unocss' + '/vite'

// https://uniapp.dcloud.net.cn/collocation/vite-config.html
export default defineConfig(async () => {
  const configDir = fileURLToPath(new URL('.', import.meta.url))

  // 通过 file:// URL 动态加载 ESM-only 的 unocss 和配置文件
  const unoConfigPath = pathToFileURL(resolve(configDir, 'uno.config.js')).href
  const unoConfig = (await import(unoConfigPath)).default

  const unocssVitePath = pathToFileURL(_require.resolve(_unocssPkg)).href
  const UnoCSS = (await import(unocssVitePath)).default

  return {
    plugins: [
      // configFile: false — 已经通过 pathToFileURL 手动加载了 uno.config.js，
      // 跳过 UnoCSS 内部的 unconfig 配置文件搜索。
      // unconfig 在 Windows + Node.js v22（process.features.typescript 为 truthy）下
      // 会直接将 Windows 绝对路径传给 import()，触发 ERR_UNSUPPORTED_ESM_URL_SCHEME。
      UnoCSS({ ...unoConfig, configFile: false }),
      uni(),
    ],
  }
})
