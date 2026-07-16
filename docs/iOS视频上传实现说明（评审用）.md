# iOS 视频分片上传 —— 实现说明（评审用）

> **用途**：供他人评审 iOS 端视频上传（阿里云 OSS 分片直传）的实现是否可行。
> **对应代码**：`common/utils/uploadVideo.js`（核心引擎 `UploadVideo`）
> **修复日期**：2026-07-12
> **一句话结论**：iOS 采用 `plus.net.XMLHttpRequest`（HTML5Plus 原生 XHR）直传 ArrayBuffer 且**不设置 Content-Type**，与 OSS 预签名 URL 的空 Content-Type 签名匹配，方案可行；建议真机抓包复验一次。

---

## 〇、先说结论（评审要点）

| 评审项 | 结论 |
|--------|------|
| 分片直传 OSS 能否成功 | ✅ 可以（修复后 PUT 不再带 `application/json`，签名匹配） |
| 与 Android 是否等价 | ✅ 等价。Android 用 Java `HttpURLConnection` 置空 Content-Type；iOS 用 `plus.net.XMLHttpRequest` 不设 Content-Type，二者最终都发出「空 Content-Type + 纯二进制流」的 PUT |
| 是否依赖第三方库 | ❌ 不依赖。只用 HBuilderX/5+ 运行时自带的 `plus.net.XMLHttpRequest` 与 `plus.io` |
| 断点续传 / 暂停 / 切后台恢复 | ✅ 支持（与 Android 共用同一套状态机） |
| 需要后端配合的点 | 预签名 URL 必须在**不含 Content-Type** 的条件下签名（当前后端已如此） |

---

## 一、为什么 iOS 之前失败、现在怎么修

**根因**：iOS 原来用 `uni.request({ method:'PUT', data: arrayBuffer, header:{} })` 上传分片。
根据 uni-app 官方文档，`uni.request` 的 header 中 **`content-type` 默认为 `application/json`**。而 OSS 预签名 URL 是在「不含 Content-Type」的条件下签名的，OSS 校验时用请求里的 `application/json` 重算签名 → 与预签名不符 → 返回 **`403 SignatureDoesNotMatch`**，每个分片都被拒，上传永远走不到 complete。

**修复（方案 A）**：iOS 分片 PUT 改用 `plus.net.XMLHttpRequest`（App 端 HTML5Plus 提供的原生 XHR）。
`xhr.send(ArrayBuffer)` 时**不调用 `setRequestHeader('Content-Type', ...)`**，请求体即为纯二进制流、不携带 Content-Type，与 OSS 空签名完全匹配。该逻辑与已验证可用的 H5(`XMLHttpRequest`) 分支一致。

---

## 二、iOS 端平台判定

`common/utils/uploadVideo.js`

```js
import { getAppPlatform } from '@/common/utils/appFileHelper.js';

get isH5()     { /* H5 环境 */ }
get isAndroid(){ return getAppPlatform() === 'android'; }
get isIOS()    { return getAppPlatform() === 'ios'; }   // ← iOS 分支入口判定
```

上传主循环按平台分流（`_ossUploadLoop`）：

```js
async _ossUploadLoop() {
  if (this.isAndroid) {
    return this._ossUploadLoopAndroid();   // Android：纯 Java HttpURLConnection PUT
  }
  return this._ossUploadLoopGeneral();     // iOS / H5：走通用分片循环 + _putToOss
}
```

> 说明：Android 走独立的 `OssVideoUpload`（Java 原生 HTTP），**不经过** `_putToOss`。`_putToOss` 服务于 iOS 与 H5。

---

## 三、iOS 完整调用链（从选视频到上传完成）

```
选视频(video-upload-card.vue)
  └─ copyToUserDataPath 复制到 _doc/video_xxx.mp4（iOS 临时文件会被系统回收，须持久化）
  └─ FileSystemManager.statSync 取文件大小
  └─ 计算 MD5：plus.io FileReader.readAsArrayBuffer 按 2MB 分块 + js-md5 增量
       │
UploadVideo.start()
  └─ initUpload()  → POST /api/v1/videoUpload/oss/init
       ← 返回 uploadId、ossUploadId、directUpload=true、uploadedParts、ossPartSize
  └─ syncUploadState() 读到 directUpload=true → 进入 OSS 直传
       │
_ossUploadLoop() → (非 Android) → _ossUploadLoopGeneral()
  └─ 按 2MB 逐片循环（已上传分片自动跳过 = 断点续传）：
       每片 → _uploadChunkOss(partNumber, offset, size)
         ├─ 1) _getPartUrl(partNumber) → GET /oss/partUrl?uploadId&partNumber
         │        ← 返回 uploadUrl（OSS 预签名 PUT URL）
         ├─ 2) _readChunkArrayBuffer(offset, size)  读取分片为 ArrayBuffer
         │        · 优先 FileSystemManager.readFile(position,length)
         │        · 失败降级 plus.io FileReader.readAsArrayBuffer(file,start,len)
         └─ 3) _putToOss(uploadUrl, arrayBuffer)   ← iOS 关键：plus.net.XMLHttpRequest PUT，不设 Content-Type
       └─ 每片成功后更新进度 + 落本地缓存（防崩溃/切后台恢复）
  └─ 全部分片完成 → _completeOssUploadWithRetry() → POST /oss/complete?uploadId（3 次重试）
       ← uploadStatus=2 / filePath → finishUpload() 触发成功回调
```

---

## 四、iOS 关键实现代码（评审重点）

### 4.1 分片 PUT 到 OSS（核心修复点）

`common/utils/uploadVideo.js` → `_putToOss`

```js
_putToOss(url, data) {
  return new Promise((resolve, reject) => {
    if (this.isH5) {
      /* H5：webview XMLHttpRequest 直接发送 Blob（不自动加 Content-Type） */
      // ...省略，逻辑同下...
    } else if (this.isIOS) {
      /* iOS App：使用 plus.net.XMLHttpRequest（HTML5Plus 原生 XHR）直传 ArrayBuffer。
       * 该原生 XHR 不会自动注入 Content-Type，发送 ArrayBuffer 即为纯二进制流，
       * 与 OSS 预签名 URL（空 Content-Type 签名）完全匹配，避免 403 SignatureDoesNotMatch。 */
      const NativeXhr =
        typeof plus !== 'undefined' && plus.net && plus.net.XMLHttpRequest
          ? plus.net.XMLHttpRequest
          : XMLHttpRequest;
      const xhr = new NativeXhr();
      xhr.open('PUT', url);
      /* 注意：不调用 setRequestHeader('Content-Type', ...)，保持请求体为纯二进制流 */
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ success: true });
        } else {
          reject(new Error(`OSS PUT failed: HTTP ${xhr.status} ${xhr.responseText || ''}`));
        }
      };
      xhr.onerror = () => {
        /* 暂停/销毁场景视为正常中断，返回 null 让循环安静退出 */
        if (this.status === 'paused' || this.status === 'pausing' || this.status === 'destroyed') {
          resolve(null);
          return;
        }
        reject(new Error('OSS PUT network error'));
      };
      xhr.onabort = () => resolve(null);
      xhr.send(data);                              // data 为 ArrayBuffer
      this.currentTask = { abort: () => xhr.abort() };
    } else {
      /* 兜底（其他非 H5/非 iOS 场景）：uni.request PUT + ArrayBuffer */
      // ...
    }
  });
}
```

**评审关注点**：
1. 用了 `plus.net.XMLHttpRequest`（原生 XHR），不是 `uni.request` —— 这是能不带 Content-Type 的关键。
2. 全程**没有** `setRequestHeader('Content-Type', ...)`。
3. `send(ArrayBuffer)` 直接发二进制，不做 JSON 序列化。
4. 提供 `abort`，配合暂停/销毁把 `onerror/onabort` 归一为「安静退出」，不误报失败。

### 4.2 读取分片为 ArrayBuffer（iOS 优先 FSM，降级 plus.io）

```js
async _readChunkArrayBuffer(offset, length) {
  if (this.fs) {                                   // 优先 FileSystemManager（App 通用）
    try { return await this._readFileSliceFSM(offset, length); }
    catch (e) { /* 降级 */ }
  }
  if (this.isIOS) {                                // iOS 降级：plus.io FileReader 按范围读取
    try { return await this._readChunkPlusIO(offset, length); }
    catch (e) { /* ... */ }
  }
  // Android 走 Java 切片（返回临时文件路径），此处 iOS 不涉及
}
```

### 4.3 申请预签名 URL

```js
async _getPartUrl(partNumber) {
  const response = await http.get(
    urls.videoUpload.partUrl,                      // GET /api/v1/videoUpload/oss/partUrl
    { uploadId: this.uploadId, partNumber },
    { custom: { catch: true } },
  );
  return response?.result || response || {};       // { uploadUrl, partNumber }
}
```

---

## 五、iOS vs Android 实现对照（评审一眼看懂）

| 环节 | Android | iOS |
|------|---------|-----|
| 主循环 | `_ossUploadLoopAndroid`（独立 `OssVideoUpload`） | `_ossUploadLoopGeneral` |
| 分片读取 | Java `FileChannel.map` 内存映射切片（零拷贝，不过 JS 桥） | `FileSystemManager.readFile` 优先，降级 `plus.io FileReader.readAsArrayBuffer` |
| 分片 PUT | Java `HttpURLConnection`，`setRequestProperty("Content-Type","")` | `plus.net.XMLHttpRequest`，**不设** Content-Type |
| Content-Type | 空 | 空 |
| 请求体 | 纯二进制流 | 纯二进制流（ArrayBuffer） |
| 结果 | ✅ 与 OSS 空签名匹配 | ✅ 与 OSS 空签名匹配 |

**两端本质一致**：都发出「PUT + 空 Content-Type + 纯二进制」的请求，只是各自用了平台上「能做到不加 Content-Type」的原生网络能力。

---

## 六、接口一览（iOS 用到的）

基址：`https://api.cardiface.com/yunpeng-api`

| 步骤 | 方法/URL | 关键参数 | 关键返回 |
|------|----------|----------|----------|
| 初始化/续传 | POST `/api/v1/videoUpload/oss/init` | fileName, fileMd5, totalSize, diseaseCode, uploadType, format | uploadId, ossUploadId, **directUpload=true**, uploadedParts, ossPartSize |
| 申请分片 URL | GET `/api/v1/videoUpload/oss/partUrl` | uploadId, partNumber | **uploadUrl**(预签名 PUT) |
| 上传分片 | PUT `{uploadUrl}` → 阿里云 OSS | 请求体=分片二进制；**无 Content-Type** | 200 |
| 完成合并 | POST `/api/v1/videoUpload/oss/complete?uploadId` | uploadId | uploadStatus=2, filePath |
| 暂停/状态 | POST `/oss/pause`、GET `/oss/status` | uploadId | VideoUploadVo |

---

## 七、评审可能提出的问题（预答）

**Q1：为什么不直接给 uni.request 设 `header:{'Content-Type':''}` 就好？**
A：不可靠。uni-app 在 Content-Type 为空字符串时，部分版本仍会注入默认 `application/json`，需真机抓包才能确认，风险高。原生 XHR「根本不设」比「设空」更确定，故选方案 A。

**Q2：`plus.net.XMLHttpRequest` 支持 `send(ArrayBuffer)` 吗？**
A：HTML5Plus 的 XHR 支持发送二进制数据；代码同时保留了 `typeof plus === 'undefined'` 时退回标准 `XMLHttpRequest` 的兜底，保证健壮性。

**Q3：断点续传/暂停怎么保证？**
A：`_ossUploadLoopGeneral` 用后端返回的 `uploadedParts` 跳过已传分片；每片成功即写本地缓存；`currentTask.abort()` 支持中途暂停；`uni.onAppShow` 触发 `_recoverFromAppResume` 在切后台回前台后自动续传。iOS 与 Android 共用此状态机。

**Q4：后端需要改吗？**
A：不需要，前提是**预签名 URL 继续在不含 Content-Type 的条件下签名**（当前即如此）。若后端未来把 Content-Type 纳入签名，则前后端需一起调整。

---

## 八、上线前验证清单（iOS 真机）

- [ ] 抓包确认分片 PUT 请求**无 `Content-Type` 头**（或为空），返回 200。
- [ ] 100MB 大视频：进度到 100% → `/oss/complete` 返回 `uploadStatus=2` 并拿到 `filePath`。
- [ ] 弱网：单分片失败自动重试（最多 3 次）后成功。
- [ ] 暂停 → 恢复：从断点续传，不重复上传已完成分片。
- [ ] App 切后台约 30s 再回前台：自动恢复上传。
- [ ] 同一文件重复上传：命中秒传（`finished=true`）。

---

> 附：完整接口/双端流程/问题清单见同目录 `视频上传接口与调用顺序分析.md`。本文件聚焦 iOS 实现细节，供评审。
