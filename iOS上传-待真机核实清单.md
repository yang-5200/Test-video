# iOS 上传：待真机核实清单

> 目的：记录「文档查过仍无法定论、必须真机钉死」的点，避免遗忘。  
> 范围：选片 → MD5 → 分片读 → OSS PUT 成功。  
> 更新日期：2026-07-16

---

## 怎么用

真机跑一遍后，在每条「核实结果」里填：`通过 / 不通过 / 不适用` + 关键日志或截图说明。  
全部钉死后，再决定是否改读片实现（不要只靠文档猜测）。

### 控制台过滤（已埋诊断日志）

HBuilderX / Xcode 控制台搜索：`iOS-Verify`

| 标签 | 对应核实点 |
|------|------------|
| `[iOS-Verify-1]` | chooseMedia `size` vs 原生/`statSync.size` |
| `[iOS-Verify-2]` | `getFileSystemManager` / UTS `nativeCopy` / `copyFileSync` |
| `[iOS-Verify-3]` | UTS / FSM `readFile` 的 `byteLength` vs `length`（前 3 片 + 不符时必打） |
| `[iOS-Verify-4]` | UTS MD5 / FSM 失败、MD5 15s 超时 |

埋点文件：`video-upload-card.vue`、`md5.js`、`uploadVideo.js`、`iosNativeFile.js`。

---

## 背景：已查清 vs 未钉死

| 状态 | 内容 |
|------|------|
| 已相对查清 | 业务顺序 init → partUrl → PUT → complete 合理；避开 `uni.request` PUT OSS（默认 `application/json`）是对的；Android 主路径走原生，少碰争议 API；iOS WiFi 新传 partSize 已改为 **2MB** |
| **2026-07-16 真机已钉死** | App-iOS **无** `getFileSystemManager`；`plus.io.FileReader` **挂死**；15s MD5 超时兜底**有效**但无法上传 → **已改走 UTS 原生**（`cardiface-oss-put`：MD5 / 分片读 / Documents 拷贝 / 文件大小） |
| 待二次真机 | 新自定义基座下 UTS 主路径是否跑通选片→complete |

---

## 待核实 1：相册 `file.size` 单位

**为何未定：**  
- uni-app 文档：`chooseMedia` 的 `tempFiles[].size` 单位为 **KB**  
- 微信小程序原文：单位为 **B**  
- 代码：Android 用 `File.length()` 覆盖为字节；**iOS 现优先 `nativeFileSize`**

**怎么查：**

```text
相册选约 3s 视频后看日志：
- chooseMedia 返回的 file.size
- [iOS-Verify-1] size compare 中的 statSize（sizeSource=uts）
```

**判定：**

| 现象 | 含义 |
|------|------|
| `stat ≈ file.size` | 多半按字节，与 init/分片一致 |
| `stat ≈ file.size * 1024` | chooseMedia 疑似按 KB，当前 iOS 会把 KB 当字节用进 init，有隐患 |

**核实结果：** _不通过（对照未完成）_ — 2026-07-16 日志仅有 chooseMedia tempFile，因 FSM 不可用未打出 size compare；改 UTS 后需再测。

---

## 待核实 2：`getFileSystemManager` 与 `copyFileSync` → `_doc/`

**为何未定：**  
- 传统 uni-app 官方兼容表：`getFileSystemManager` 偏 **HarmonyOS**  
- 社区长期说法：App-plus 应用 `plus.io`  
- 代码曾假设 App iOS 可用 FSM；**现已改为 UTS `nativeCopyFile` → Documents 优先**

**怎么查：**

```text
1. typeof uni.getFileSystemManager === 'function' ?
2. 是否打出日志：
   [iOS-Verify-2] nativeCopy OK: ...
   或
   [iOS-Verify-2] copyFile SKIP / FAIL ...
```

**判定：**

| 现象 | 含义 |
|------|------|
| 有「nativeCopy OK」且 path 在 Documents | UTS 持久化可用 |
| 有「copyFile 成功」且路径为 `_doc/...` | FSM 拷贝可用（次优） |
| 失败仍走 temp | 长传/切后台有 temp 被清风险 |

**核实结果：** _不通过_ — 2026-07-16：`hasFsm:false`，`copyFile SKIP: getFileSystemManager 不可用`。已改 UTS nativeCopy，**需重新打自定义基座后再验**。

---

## 待核实 3：FSM `readFile({ position, length })` 是否真切片

**为何未定：**  
- 微信小程序官方支持 `position` / `length`  
- 传统 App 官方不保证  
- **现主路径改为 UTS `nativeReadFileChunk`（Base64）**；FSM 仅作降级

**怎么查：**

```text
读第一片时打日志：
- [iOS-Verify-3] UTS readFile chunk: expectLength / actualByteLength / match
```

**判定：**

| 现象 | 含义 |
|------|------|
| 每片 `byteLength === length`（末片可更短） | UTS/FSM 分片读可用 |
| 恒等于整文件、或失败、或长度错乱 | 须再查原生实现 |

**核实结果：** _不适用_ — 2026-07-16：FSM 不存在，到不了 `readFile`。改 UTS 后看 `[iOS-Verify-3] UTS readFile chunk`。

---

## 待核实 4：FSM 失败后的 plus.io，以及 MD5 超时兜底

**为何未定：**  
- HTML5+ 官方 FileReader **未文档化** `readAsArrayBuffer`，更无三参数范围读  
- 历史挂死多出在 `plus.io.FileReader`  
- **现：iOS MD5 / 分片读优先 UTS；不再默认降级 plus.io**；整体仍 **15s 超时**

**怎么查：**

```text
1. 正常路径：日志 [iOS-Verify-4] MD5 UTS OK，loading 关闭，能进 init
2. 若 UTS 不可用：应快速失败或 15s timeout + hideLoading +「MD5 Error」，不无限转圈
```

**判定：**

| 现象 | 含义 |
|------|------|
| UTS 成功快算完 | 本机主路径可用 |
| 失败 ≤15s 报错且可再操作 | 超时/错误兜底生效 |
| 仍无限转圈 | 超时或 hideLoading 未生效，需再查 |

**核实结果：** _超时兜底通过 / 主路径不通过_ — 2026-07-16：FSM FAIL → 进 plus.io → 15s `MD5 TIMEOUT`；`hideLoading` + MD5 Error 正常。**已去掉默认 plus.io 降级，改 UTS MD5；需重新打自定义基座后再验「MD5 UTS OK」。**

---

## 相关代码位置（便于对照）

| 步骤 | 文件 |
|------|------|
| 选相册 / 相机 / copy Documents | `components/video-upload-card/video-upload-card.vue` |
| iOS UTS 适配 | `common/utils/iosNativeFile.js` |
| MD5（UTS 优先 + 15s） | `common/utils/md5.js` |
| 分片读 / PUT | `common/utils/uploadVideo.js` |
| UTS 原生实现 | `uni_modules/cardiface-oss-put/utssdk/app-ios/index.uts` |
| iOS WiFi partSize（现 2MB） | `common/utils/networkUploadConfig.js` → `IOS_WIFI_OSS_PART_SIZE` |

---

## 明确不做（本清单不负责）

- 不在本轮实现 iOS 原生 `putOssPart`（继续 XHR）  
- 不在此清单内改 OSS init / complete 接口契约  

---

## 一句话

> 2026-07-16 真机已钉死：FSM 不可用 + plus.io 挂死。  
> **已改走 UTS 原生读片/MD5**；请 **重新云打包自定义基座** 后再跑一遍 `iOS-Verify`，确认选片 → MD5 → PUT → complete。
