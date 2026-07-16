# cardiface-oss-put

- **Android**：后台线程 OSS 分片 `PUT` + `abort`
- **iOS**：原生文件 MD5 / 分片读 / Documents 拷贝 / 文件大小（PUT 仍走 JS XHR）

## API

### Android PUT

- `putOssPart({ filePath, offset, size, url, onProgress, success, fail })`
- `abortOssPut()` — pause 时立刻 `disconnect`，不阻塞 JS
- `isOssPutBusy()`

### iOS 文件（App 自定义基座）

- `nativeComputeFileMd5({ filePath, success, fail })` → `{ md5, fileSize }`
- `nativeReadFileChunk({ filePath, offset, size, success, fail })` → `{ base64, byteLength }`
- `nativeCopyFile({ srcPath, destFileName?, success, fail })` → `{ path }`（Documents 下绝对路径）
- `nativeFileSize({ filePath, success, fail })` → `{ size }`

## 注意事项

- **需要自定义调试基座 / 云打包**后才能在真机使用 UTS 原生能力。
- iOS PUT 不走本插件，继续现有 XHR；仅读文件能力下沉原生。
- Content-Type 置空、`Connection: close`，与预签名 OSS PUT 一致。
