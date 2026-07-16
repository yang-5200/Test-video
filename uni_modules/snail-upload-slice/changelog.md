## 1.0.1（2026-06-17）
增加内置demo
## 更新日志

### 1.0.0（2026-06-17）
- 初始版本发布
- 支持文件分片上传
- 支持断点续传（需配置 checkApi）
- 支持秒传（服务端返回 uploaded: true）
- 支持并发控制（concurrency 参数）
- 支持失败自动重试（retryCount + retryDelay 参数）
- 支持暂停/继续/取消
- 支持实时进度展示
- 支持图片缩略图预览
- 支持自定义触发器插槽（trigger slot）
- 支持外部文件列表回显（value prop）
- 提供 JS 工具类 SliceUploader，可脱离 UI 组件独立使用
- 所有接口字段名均可配置，适配不同后端规范
