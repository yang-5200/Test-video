# iOS 视频选择 / 录制与上传流程说明

> 本文档描述 **iOS App（uni-app + 5+ Runtime）** 端，从首页点击「Local Files」或「Camera Recording」起，到视频上传完成（`stage = success`）的完整链路。  
> 入口组件：`components/video-upload-card/video-upload-card.vue`  
> 上传控制器：`common/utils/uploadVideo.js`  
> 接口定义：`common/api/modules/videoUpload.js`

---

## 1. 总览

```
用户点击来源
    │
    ├─ Local Files ──► uni.chooseMedia(album) ──┐
    │                                            │
    └─ Camera Recording ──► 引导弹窗 ──►         │
         uni.chooseVideo(camera, front) ─────────┤
                                                 ▼
                                    handleVideoSelected()
                                                 │
                          ┌──────────────────────┼──────────────────────┐
                          ▼                      ▼                      ▼
                   iOS 路径持久化            校验格式/时长/大小       计算文件 MD5
                   (_doc/ 复制)                                           │
                                                                        ▼
                                                              流量网络确认弹窗
                                                                        │
                                                                        ▼
                                                         UploadVideo.start()
                                                                        │
                                                                        ▼
                                              POST /api/v1/videoUpload/oss/init
                                                                        │
                                                                        ▼
                                    分片循环（iOS：FSM/plus.io 读片 + XHR PUT OSS）
                                    每片：GET partUrl → 读 ArrayBuffer → PUT 签名 URL
                                                                        │
                                                                        ▼
                                              POST /api/v1/videoUpload/oss/complete
                                                                        │
                                                                        ▼
                                                         UI：success（可分析）
```

**生产环境默认走 OSS 直传**（`directUpload = true`）。  
iOS 分片上传走 `_ossUploadLoopGeneral`（ArrayBuffer + XMLHttpRequest PUT），与 Android 的 Java 流式路径不同。

---

## 2. 涉及文件与职责

| 文件 | 职责 |
|------|------|
| `pages/home/index.vue` | 挂载 `video-upload-card`，上传成功后可跳转分析页 |
| `components/video-upload-card/video-upload-card.vue` | 来源选择、选片/录制、校验、建上传器、暂停/重试 UI |
| `common/utils/uploadVideo.js` | 上传状态机：init / 分片 / pause / resume / complete |
| `common/utils/md5.js` | iOS 用 `plus.io` 分片读文件 + `js-md5` 增量算 MD5 |
| `common/utils/appFileHelper.js` | 平台判断、`_doc/` 等虚拟路径解析 |
| `common/utils/networkUploadConfig.js` | 按网络决定分片大小（iOS WiFi 建议 1MB） |
| `common/api/modules/videoUpload.js` | OSS 相关后端路径 |

---

## 3. 前置条件

1. 用户需先选择疾病分类（`diseaseCode`）。未选择时点击来源会弹「Please Select Category」。
2. 上传进行中（`stage === uploading`）时不能再切换来源。
3. 约束：
   - 格式：`mp4` / `mov` / `avi`
   - 时长：≤ **120 秒**
   - 大小：≤ **500MB**

---

## 4. 步骤一：点击来源（Local / Camera）

**实现位置**：`handleSelectSrc(src)`

| 操作 | 实现 |
|------|------|
| 校验是否可点 | `isSourceSelectable`：上传中禁止切换 |
| 校验疾病分类 | 无 `diseaseCode` → `uiModal = 'disease'` |
| 切换 UI 选中态 | `selectedSrc = 'local' \| 'cam'` |
| Local Files | 直接调用 `pickLocalVideo()` |
| Camera Recording | 先弹引导框 `uiModal = 'cam'`，用户点「I Understand」再录制 |

---

## 5. 步骤二：选取或录制视频

### 5.1 本地文件（Local Files）

**函数**：`pickLocalVideo()`

iOS App 端优先：

```js
uni.chooseMedia({
  count: 1,
  mediaType: ['video'],
  sourceType: ['album'],
  maxDuration: 120,
})
```

| 项 | 说明 |
|----|------|
| API | `uni.chooseMedia`（App 有 `plus` 时） |
| 作用 | 打开系统相册选 1 个视频 |
| 成功回调 | 取 `res.tempFiles[0]`，转成统一结构后进 `handleVideoSelected(..., 'local')` |
| 取消/失败 | 恢复 `previousSelectedSrc`；非 cancel 则 toast |

`uploadType` 后续传给后端：**0 = 本地相册**。

### 5.2 自拍录制（Camera Recording）

**函数**：`handleConfirmCamera()`

```js
uni.chooseVideo({
  sourceType: ['camera'],
  maxDuration: 120,
  camera: 'front',
  compressed: false,  // 关闭二次压缩，保留原画质
})
```

| 项 | 说明 |
|----|------|
| API | `uni.chooseVideo` |
| 作用 | 调起前置摄像头录制，最长 120s |
| `compressed: false` | 避免系统二次压缩导致发糊 |
| 成功回调 | `handleVideoSelected(res, 'cam')` |
| 取消/失败 | 恢复来源选中态 |

`uploadType`：**1 = 实时拍摄**。

---

## 6. 步骤三：iOS 文件落地与元信息（选完/录完即执行）

**函数**：`handleVideoSelected(res, sourceType)`

### 6.1 路径规范化

若路径为 `_doc/`、`_www/`、`_downloads/` 等虚拟路径，调用：

```js
normalizeAppFilePath(path)  // common/utils/appFileHelper.js
```

### 6.2 iOS 临时文件持久化（关键）

系统 `tempFilePath` 在切后台或长时间分片上传时可能被回收。iOS 会立刻复制到应用私有目录：

```js
// copyToUserDataPath
const savedPath = `_doc/video_${Date.now()}.${suffix}`;
uni.getFileSystemManager().copyFileSync(tempPath, savedPath);
```

之后所有 MD5 / 分片读取都用 `savedPath`，不再依赖系统临时目录。

### 6.3 文件大小

- `res.size` 可能为 0（尤其录制）
- iOS 兜底：`uni.getFileSystemManager().statSync(path).size`
- 上传器内还会再用 `plus.io` / FSM 校准

### 6.4 格式兜底

相机返回路径可能无后缀 → 默认 `mp4`。

---

## 7. 步骤四：计算文件 MD5

**实现**：`computeFileMd5(path, fileSize)` → `common/utils/md5.js`

| 平台 | 方式 |
|------|------|
| iOS | `plus.io` FileReader 按 2MB 范围读 + `js-md5` 增量更新 |
| Android | 优先 Java `MessageDigest`，失败再降级 plus.io |

UI：`uni.showLoading({ title: 'Computing checksum...' })`  
用途：后端断点续传 / 去重 / 校验（`fileMd5` 写入 init Body）。

---

## 8. 步骤五：业务校验

| 校验项 | 条件 | 失败表现 |
|--------|------|----------|
| 格式 | 必须是 mp4/mov/avi | 错误弹窗 Unsupported Format |
| 时长 | ≤ 120s | Video Too Long |
| 大小 | ≤ 500MB | File Too Large |

---

## 9. 步骤六：网络确认

**实现**：`getCurrentNetworkType()` + `isMobileNetwork()`

| 网络 | 行为 |
|------|------|
| 蜂窝（2g/3g/4g/5g） | Modal 提示流量消耗，用户确认后才上传 |
| `none` | 报错 No Network |
| WiFi / unknown | 直接上传 |

---

## 10. 步骤七：创建上传器并开始

**函数**：`createUploader(options)` → `new UploadVideo(...)` → `uploader.start()`

写入字段示例：

| 字段 | 含义 |
|------|------|
| `filePath` | iOS 已持久化的 `_doc/...` 路径 |
| `fileName` | 展示/上报用文件名 |
| `fileMd5` | 文件校验和 |
| `totalSize` | 字节大小 |
| `duration` / `format` / `resolution` | 视频元信息 |
| `uploadType` | 0 本地 / 1 相机 |
| `diseaseCode` | 疾病分类 |
| `forceNew: true` | 新选视频，强制新建任务（不走静默续传） |

并调用 `uploader.enableAppResumeRecovery()`：App 从后台回前台时，若仍在 uploading，自动做恢复校准。

### 10.1 `UploadVideo.start()`（iOS）

1. 解析 `_doc` 等虚拟路径（如需要）  
2. 用 `plus.io` / FSM 确认 `totalSize`  
3. `setState('uploading')`  
4. `initUpload()` → 见下一节  
5. `syncUploadState(result)`：同步 `uploadId`、`ossUploadId`、`partSize`、已传分片等  
6. `uploadLoop()` → 因 `directUpload=true` 进入 `_ossUploadLoop()` → iOS 走 `_ossUploadLoopGeneral()`

---

## 11. 后端接口一览（OSS 直传）

路径前缀：`/api/v1/videoUpload/oss`（由 `http` + `API_BASE_URL` 拼完整地址）

### 11.1 `POST .../init` — 初始化上传（新选视频必调）

**何时**：首次 `start()`，且非 resume/restart 模式。

**Body**：

```json
{
  "fileName": "xxx.mp4",
  "fileMd5": "32位小写md5",
  "totalSize": 12345678,
  "diseaseCode": "xxx",
  "uploadType": 0,
  "duration": 60,
  "resolution": "1920x1080",
  "format": "MP4"
}
```

**作用**：在服务端创建上传记录；开通 OSS Multipart；返回 `uploadId`、`ossUploadId`、`objectKey`、`partSize`、`uploadedParts`、`directUpload` 等。

客户端据此锁定会话内 `ossPartSize`（见网络策略）。

---

### 11.2 `GET .../partUrl?uploadId=&partNumber=` — 拿分片预签名 URL

**何时**：每个 OSS 分片上传前。

**作用**：返回该分片的 `uploadUrl`（预签名），客户端 **直接 PUT 到 OSS**，文件字节不经过业务服务器。

iOS 单片流程（`_uploadChunkOss`）：

1. `GET partUrl`  
2. `_readChunkArrayBuffer`：优先 `FileSystemManager.readFile({ position, length })`，失败再用 `plus.io` 按范围读  
3. `_putToOss`：`XMLHttpRequest` `PUT` 签名 URL，Body 为 ArrayBuffer  
4. 成功后更新本地 offset / 进度 / `UploadCache`

单片失败自动重试最多 3 次；超时默认约 80s。

---

### 11.3 `POST .../complete?uploadId=` — 完成 multipart

**何时**：所有分片 PUT 成功之后（`_completeOssUploadWithRetry`，最多再试一次间隔 2s）。

**作用**：

- 服务端查 OSS 已传分片并校验与 `totalSize` 一致  
- 调用 OSS `CompleteMultipartUpload`  
- 更新上传记录为完成态  

成功后 `finishUpload()` → 卡片 `stage = success`，向首页 `emit('success')`。

---

### 11.4 `POST .../pause?uploadId=` — 暂停

**何时**：用户点暂停；UI 先切到 paused，后台 `uploader.pause()`。

**客户端行为**：

1. 立刻 abort 当前 XHR（废弃当前片，resume 时可同 `partNumber` 覆盖重传）  
2. 本地缓存进度  
3. 调 pause 接口，用返回的 `uploadedSize` 校准 offset（取本地与服务端较大值）

---

### 11.5 `POST .../resume` — 继续上传

**何时**：用户从暂停恢复；Body 字段与 init 类似（含 `fileMd5` 等）。

**作用**：服务端返回当前进度与 `uploadedParts`，客户端跳过已完成分片继续 PUT。

---

### 11.6 `POST .../restart?uploadId=` — 失败重试

**何时**：上传失败后点 Retry（最多 3 次）。

**作用**：按原 `uploadId` 重置/重建上传任务，再走分片循环。

---

### 11.7 `GET .../status?uploadId=` — 查状态

**何时**：前后台恢复、`recoverByUploadId` 等场景。

**作用**：拉取服务端进度与状态，决定是否继续或已完成。

---

### 11.8（兜底）`POST /api/v1/videoUpload/chunk` — 本地分片上传

仅当 `directUpload !== true`（测试/非 OSS 模式）时使用。  
生产 OSS 模式下由 Filter 拦截，**iOS 正式流程不走此接口**。

---

## 12. iOS OSS 分片策略

配置见 `common/utils/networkUploadConfig.js`：

| 网络 | 新传建议 partSize | 说明 |
|------|-------------------|------|
| iOS WiFi | **1MB** | ArrayBuffer 整片进内存，比 Android WiFi(4MB) 更保守 |
| 蜂窝 | **512KB** | 弱网更稳 |
| 续传 | **跟已有分片尺寸** | 同一 `ossUploadId` 会话锁定，切网不改 partSize |

切网：订阅网络变化 → abort 当前片 → 同 `partNumber` 重试；超时等写入配置可换，分片大小不变。

---

## 13. UI 状态机（卡片）

| stage | 含义 |
|-------|------|
| `idle` | 未上传 / 刚选完待开传 |
| `uploading` | 上传中（含 resuming/pausing 的过渡） |
| `paused` | 已暂停 |
| `success` | 上传完成，可点 Analyze |
| `failed` | 失败，可 Retry |
| `terminated` | 主动终止 |

暂停按钮：UI 立即切换 → 后台 `pause()` / 防抖 500ms 后确认 `resume()`，避免连点打乱接口顺序。

---

## 14. 本地缓存（防崩溃 / 进度）

`UploadCache`（`uni.setStorageSync`，key 前缀 `video_upload_`）在 init、分片进度、pause 时写入，完成或重置时清除。

说明：冷启动时 `App.vue` 会清上传缓存，**当前不自动热恢复未完成任务**；会话内暂停续传仍依赖缓存 + 后端 `uploadedParts`。

---

## 15. 上传完成后的页面行为

1. `video-upload-card`：`stage = success`，展示文件名、大小、Format validated  
2. `pages/home/index.vue`：`@success` 收到结果；Analyze 按钮在 `canAnalyze()` 为 true 时可用  
3. 用户点 Analyze → `markSuccessConsumed()` → 跳转 `/pages/analyzing/index?uploadId=...`  
4. 再次回到首页且已消费成功态 → `onShow` 中 `reset()` 回初始态  

之后的 AI 分析接口（如 `aiTask` 提交）已超出「选片/录制 → 上传完成」范围，本文不展开。

---

## 16. 两条入口对照（iOS）

| 步骤 | Local Files | Camera Recording |
|------|-------------|------------------|
| 点击 | `handleSelectSrc('local')` | `handleSelectSrc('cam')` → 引导弹窗 |
| 系统 API | `uni.chooseMedia` album | `uni.chooseVideo` camera + front |
| 临时文件 | 相册 temp → 复制到 `_doc/` | 录制 temp → 复制到 `_doc/` |
| `uploadType` | 0 | 1 |
| MD5 / 校验 / 网络提示 | 相同 | 相同 |
| 上传接口链 | init → partUrl×N + PUT OSS → complete | 同左 |

---

## 17. 关键说明（iOS 特有）

1. **必须持久化到 `_doc/`**：否则后台/长传时 temp 被清会导致后续分片读失败。  
2. **读片**：FSM `readFile(position, length)` 优先，`plus.io` 兜底——不要用 Android 那套 Java FileChannel。  
3. **写 OSS**：JS 侧 XHR PUT ArrayBuffer，不是 Android 的 Java/UTS 流式 PUT。  
4. **分片偏小（WiFi 1MB）**：降低整片 ArrayBuffer 内存压力。  
5. **录制关闭压缩**：`compressed: false` 保证画质。

---

## 18. 相关源码索引

| 步骤 | 位置 |
|------|------|
| 选来源 / 相册 / 相机 | `video-upload-card.vue` → `handleSelectSrc` / `pickLocalVideo` / `handleConfirmCamera` |
| 选后处理与 iOS 复制 | `handleVideoSelected` / `copyToUserDataPath` |
| MD5 | `common/utils/md5.js` → `computeFileMd5` |
| 上传主控 | `common/utils/uploadVideo.js` → `start` / `initUpload` / `_ossUploadLoopGeneral` |
| 单片 PUT | `_uploadChunkOss` / `_putToOss` |
| 接口路径 | `common/api/modules/videoUpload.js` |
| 分片大小策略 | `common/utils/networkUploadConfig.js` |

---

*文档基于当前仓库 `apple` 分支实现整理，若接口前缀或 OSS 开关变更，以 `common/api/modules/videoUpload.js` 与后端约定为准。*
