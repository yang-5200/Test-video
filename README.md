# app-basics3 基础版 uni-app 项目

> 基于 [app-basics2](https://github.com) 迁移的 uni-app 基础脚手架。  
> 开发工具：**HBuilderX 4.x**；包管理：**pnpm**；样式：**UnoCSS + Design Tokens**；状态：**Pinia**；请求：**axios**。

---

## 与 basics2 的主要差异

| 项目 | basics2 | basics3 |
|------|---------|---------|
| 原子样式 | `public.scss` 循环工具类 | **UnoCSS**（`public.scss` 已移除） |
| UI 库 | uview-plus | **无**（使用 cu 组件 + UnoCSS） |
| HTTP | uview `http` | **axios** + `uni.request` 适配器 |
| 系统 Hook | `common/utils/useSystemUtil.js` | `hooks/useSystemUtil.js` |
| 包管理 | npm | **pnpm**（`.npmrc`：`node-linker=hoisted`） |

cu 组件中仍保留的 basics2 类名（如 `align-center`、`padding-lr`）由 **`uno.config.js` legacy shortcuts** 映射到 UnoCSS；新代码请直接写 UnoCSS 原子类。

---

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

勿与 npm 混装，勿使用 HBuilderX 菜单「npm 安装依赖」。

### 2. 生成样式变量（修改 token 后执行）

```bash
pnpm run build:style
```

### 3. 生成 cu 组件类型（新增 `cu-*` 后 / Cursor 跳转用）

在 Cursor / VS Code 中，模板里的 `<cu-*>` 需配合 `components.d.ts` 才能 **Cmd + 点击** 跳转到组件文件：

```bash
pnpm run gen:components-dts
```

新增或删除 `components/cu-components/cu-*` 后执行一次；生成物为根目录 `components.d.ts`（勿手改）。修改后若跳转未生效，重载编辑器窗口。

### 4. 运行

用 HBuilderX 打开项目 → 运行到浏览器 / 模拟器 / 真机。

若编译报依赖找不到，删除 `node_modules` 后重新 `pnpm install`；若仍引用旧 uview 缓存，删除 `unpackage/dist/cache` 再编译。

---

## 目录结构

```
app-basics3/
├── common/                         公共模块
│   ├── api/                        接口（axios）
│   │   ├── http.js                 请求实例 + 拦截器
│   │   ├── index.js                导出 http / urls，注册 $http
│   │   └── urls.js                 接口地址常量
│   ├── config.js                   环境配置（HOST、路径等）
│   ├── style/
│   │   ├── tokens/                 Design Token 源 JSON
│   │   ├── variables.*             生成物（勿手改）
│   │   ├── base.scss               全局 reset + grid 等复杂布局
│   │   └── icon.css                cu 图标字体
│   └── utils/                      工具函数（util、upload、validate 等）
├── components/
│   ├── cu-components/              业务公共组件（easycom: cu-*，含 cu-authpup 等）
├── components.d.ts                 生成物：cu-* 全局组件类型（Volar 跳转）
├── scripts/
│   └── gen-components-dts.js     扫描 cu-components 生成 components.d.ts
├── hooks/                          组合式 hooks
│   ├── useAuth.js                  权限申请
│   ├── useSystemUtil.js            状态栏 / 导航栏高度
│   ├── useCountDown.js             验证码倒计时
│   ├── useLoadList.js              分页列表
│   └── useNavbarImmerse.js         导航栏沉浸式
├── pages/
│   ├── index/                      首页 demo
│   ├── avatarCropper/              头像裁剪
│   └── pop/                        APP 压窗屏（#ifdef APP-PLUS）
├── stores/                         Pinia
├── static/                         静态资源
├── uni_modules/                    插件（mp-html、uni-popup 等）
├── main.js                         入口（Pinia + api）
├── App.vue                         全局样式入口
├── pages.json                      页面与 easycom
├── uni.scss                        全局 SCSS 变量注入
├── uno.config.js                   UnoCSS 配置
├── vite.config.js                  Vite + UnoCSS 插件
├── style.dictionary.js             Token 构建脚本
└── .cursor/rules/project-basics.mdc  AI / 团队约定
```

---

## 样式体系

### 编写优先级

1. **UnoCSS 原子类**：`flex`、`mt-20`、`text-28`、`bg-df`、`text-page` 等
2. **语义色 Token**：`uno.config.js` 已桥接 `page`、`df`、`border` 等
3. **万不得已**才写 `<style>` / SCSS
4. **禁止**新增 `public.scss` 式循环工具类；存量 basics2 类名见 `uno.config.js` shortcuts

### 修改主题色

1. 编辑 `common/style/tokens/config.json`、`cuComponentsColor.json`
2. 执行 `pnpm run build:style`
3. 不要手改 `variables.css` / `variables.scss` / `variables.js`

### UnoCSS 示例

```vue
<view class="flex items-center px-32 py-20 bg-page text-df">
  <text class="text-28 text-font">标题</text>
</view>
```

数字类名对应 rpx：`mt-20` → `margin-top: 20rpx`（见 `uno.config.js`）。

---

## 状态管理（Pinia）

Store 位于 `stores/`，持久化使用 `pinia-plugin-persistedstate` + `uni.storage`。

```vue
<script setup>
import { storeToRefs } from 'pinia'
import { useUserStore } from '@/stores/user.js'

const userStore = useUserStore()
const { userInfo } = storeToRefs(userStore)   // state 必须用 storeToRefs
const { setUserName } = userStore             // action 直接从 store 取

const submit = () => {
  setUserName('新名字')
}
</script>
```

> **注意**：不要 `const { userInfo } = useUserStore()` 解构 state，会丢失响应式。

新增 store 时在 `persist.pick` 中指定需要持久化的字段。

---

## 接口请求（axios）

配置见 `common/config.js` 的 `API_BASE_URL`。接口路径维护在 `common/api/urls.js`。

### 表单提交

```js
import { http, urls } from '@/common/api/index.js'
import { toast, loading } from '@/common/utils/util.js'

loading('操作中')
http.post(urls.xxx, { key: 'value' }).then((res) => {
  uni.hideLoading()
  if (res.code === 1) {
    toast(res.msg, 'success')
  }
}).catch((err) => {
  uni.hideLoading()
  toast('请求错误：' + (err.msg || err.message))
})
```

### GET 请求

```js
// 第二个参数为 query，与 basics2 写法一致
http.get(urls.xxx, { id: 1 })
```

### 拦截器行为

- 自动在 header 携带 `token`（来自 `stores/user.js`）
- 业务 `code !== 1` 时返回 data；若 config 含 `custom: { catch: true }` 则 reject
- `code === 401` 时 toast 并 `reLaunch` 到 `LOGIN_PAGE_PATH`

---

## 公共工具

| 模块 | 说明 |
|------|------|
| `common/utils/util.js` | `toPath`、`back`、`toast`、`loading`、`debounce` 等 |
| `common/utils/validate.js` | 表单校验 |
| `common/utils/upload*.js` | 图片 / 视频 / 文件上传 |
| `hooks/useLoadList.js` | 分页列表（下拉刷新、上拉加载） |
| `hooks/useCountDown.js` | 验证码倒计时 |
| `hooks/useSystemUtil.js` | 状态栏高度、TabBar 内容区 CSS 变量 |
| `hooks/useNavbarImmerse.js` | 导航栏滚动沉浸式 |
| `hooks/useAuth.js` | 配合 `cu-authpup` 申请相机 / 相册等权限 |

### 页面跳转

```js
import { toPath } from '@/common/utils/util.js'

toPath('/pages/index/index')
toPath({
  path: '/pages/avatarCropper/avatarCropper',
  query: { src: filePath, destWidth: 300 },
})
```

---

## cu 组件

- 目录：`components/cu-components/`
- 自动引入：`pages.json` → `easycom` 规则 `^cu-(.*)`
- **IDE 跳转**：Cursor / VS Code 安装 **Vue - Official（Volar）**，执行 `pnpm run gen:components-dts` 生成 `components.d.ts`，即可在模板中对 `<cu-nav-bar>` 等标签 **Cmd + 点击** 跳转（详见「快速开始」第 3 步）
- 详细 API：见 `components/cu-components/README.md`
- `cu-nav-bar`、首页 demo 已用 **UnoCSS**；其余 cu 组件模板中的 basics2 类名由 `uno.config.js` 兼容，组件 scoped SCSS 仍保留

常用组件：`cu-nav-bar`、`cu-img`、`cu-radio`、`cu-layer`、`cu-popup-group`、`cu-media-upload`、`cu-picker` 等。

---

## 配置文件说明

`common/config.js`：

| 常量 | 说明 |
|------|------|
| `API_BASE_URL` | 接口根路径 |
| `LOGIN_PAGE_PATH` | 未登录 / 401 跳转页（需按业务补页面） |
| `HOME_PAGE_PATH` | 首页路径 |
| `UPLOAD_FILE_URL` | 上传接口 |
| `FILE_STATIC_BASE_URL` | 静态资源域名（写入 token 生成物） |

---

## 内置页面

| 路径 | 说明 |
|------|------|
| `pages/index/index` | 首页 demo：Pinia、cu-nav-bar、cu-img、头像裁剪、cu-radio |
| `pages/avatarCropper/avatarCropper` | 头像裁剪（`uni.$emit('uAvatarCropper')` 回传） |
| `pages/pop/index` | APP 公共弹层压窗屏 |

---

## 依赖说明

**dependencies**：`axios`、`pinia`、`pinia-plugin-persistedstate`、`destr`、`deep-pick-omit`、`style-dictionary`、`nanoid`

**devDependencies**：`unocss`、`unocss-preset-weapp`、`@dcloudio/types`

SCSS 由 **HBuilderX 内置** 提供，不要单独安装 `sass`。

---

## 更多约定

完整开发规范见 `.cursor/rules/project-basics.mdc`（样式优先级、pnpm、注释规范等）。
