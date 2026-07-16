/**
 * OSS 视频分片上传模块（Vue3 + uni-app App端）
 *
 * 标准方案：App → 后端获取 OSS 预签名 URL → App 直接 PUT 上传 OSS → 通知后端完成
 *
 * 文件读取策略：
 *   - 优先使用 FileSystemManager.readFile(position, length)（iOS/小程序/部分 Android）
 *   - Android FSM 不可用时降级到 Java 原生 API（transferTo 切片 + FileInputStream 读取）
 *
 * 不使用 uni.uploadFile（POST+multipart 与 OSS PUT+二进制流不兼容）
 *
 * 使用方式：
 *   import OssVideoUpload from '@/common/utils/ossVideoUpload.js'
 *
 *   const uploader = new OssVideoUpload({
 *     filePath: '/storage/emulated/0/xxx.mp4',
 *     fileName: 'video.mp4',
 *     fileMd5: 'abc123...',
 *     totalSize: 30109851,
 *     diseaseCode: 'AF',
 *     uploadType: 0,
 *     duration: 30,
 *     format: 'MP4',
 *     onProgress: (info) => { console.log(info.progress + '%') },
 *     onSuccess: (result) => { console.log('上传成功', result) },
 *     onError: (err) => { console.error('上传失败', err) },
 *   })
 *   uploader.start()
 */

import { http, urls } from '@/common/api/index.js';
import {
  OSS_PART_SIZE,
  NETWORK_TYPE,
  getCurrentNetworkType,
  getCurrentNetworkTypeSync,
  getUploadConfigByNetwork,
  resolveSessionPartSize,
  subscribeNetworkChange,
  unregisterNetworkListener,
} from './networkUploadConfig.js';
import {
  isNativeOssPutAvailable,
  putOssPartAsync,
  abortNativeOssPut,
  disableNativeOssPut,
} from './ossNativePut.js';

// ==================== 常量 ====================

/** 未解析到会话锁时的兜底（流量档 512KB） */
const DEFAULT_PART_SIZE = OSS_PART_SIZE;

/** 单分片最大重试次数兜底（实际优先读 _currentUploadConfig.maxPartRetry） */
const MAX_PART_RETRY = 3;

/** 分片重试递增间隔兜底（实际优先读 _currentUploadConfig.partRetryDelays） */
const PART_RETRY_DELAYS = [1000, 3000, 5000];

/** complete 最大重试次数 */
const MAX_COMPLETE_RETRY = 3;

/** complete 重试间隔（毫秒） */
const COMPLETE_RETRY_DELAY = 2000;

/** 连续超时阈值 —— 达到此数量触发网络波动警告 */
const CONSECUTIVE_TIMEOUT_THRESHOLD = 3;

/** 上传状态枚举 */
const STATUS = {
  IDLE: 'idle',
  UPLOADING: 'uploading',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  FAILED: 'failed',
};

// ==================== 主类 ====================

class OssVideoUpload {
  /**
   * @param {Object} options
   * @param {string} options.filePath - 视频文件绝对路径
   * @param {string} options.fileName - 原始文件名（含扩展名）
   * @param {string} options.fileMd5 - 文件 MD5（32位小写十六进制）
   * @param {number} options.totalSize - 文件总大小（字节）
   * @param {string} options.diseaseCode - 疾病编码
   * @param {number} options.uploadType - 上传类型：0=本地相册, 1=相机录制
   * @param {number} [options.duration] - 视频时长（秒）
   * @param {string} [options.resolution] - 分辨率，如 "1920x1080"
   * @param {string} [options.format] - 视频格式，如 "MP4"
   * @param {Function} [options.onProgress] - 进度回调 ({ uploadedSize, totalSize, progress, uploadId }) => void
   * @param {Function} [options.onSuccess] - 成功回调 (result) => void
   * @param {Function} [options.onError] - 错误回调 (error) => void
   * @param {Function} [options.onStateChange] - 状态变化回调 (status) => void
   */
  constructor(options = {}) {
    /* 必填参数 */
    this.filePath = options.filePath || '';
    this.fileName = options.fileName || '';
    this.fileMd5 = options.fileMd5 || '';
    this.totalSize = Number(options.totalSize) || 0;
    this.diseaseCode = options.diseaseCode || '';
    this.uploadType = Number(options.uploadType) || 0;
    this.format = (options.format || 'MP4').toUpperCase();

    /* 选填参数 */
    this.duration = Number(options.duration) || 0;
    this.resolution = options.resolution || '';

    /* 回调函数 */
    this.onProgress = options.onProgress || (() => {});
    this.onSuccess = options.onSuccess || (() => {});
    this.onError = options.onError || (() => {});
    this.onStateChange = options.onStateChange || (() => {});
    /** 网络波动警告回调 —— 连续超时时触发 */
    this.onNetworkWarning = options.onNetworkWarning || (() => {});

    /* 内部状态 */
    this.status = STATUS.IDLE;
    this.uploadId = '';
    this.ossPartSize = 0;
    this.uploadedParts = [];
    this.currentOffset = 0;
    this.destroyed = false;
    this._currentTask = null;

    /** _uploadLoop 的 Promise 引用（pause 时等待循环退出） */
    this._loopPromise = null;
    /** 当前 Java HTTP 连接（pause/destroy 时强制断开，防 native 残留闪退） */
    this._activeConn = null;
    /** 当前 Java HTTP 输出通道（pause/destroy 时强制关闭） */
    this._activeChannel = null;
    /** 当前 Java 文件输入流（pause/destroy 时强制关闭） */
    this._activeFis = null;
    /** 当前 Java 文件通道（pause/destroy 时强制关闭） */
    this._activeFileChannel = null;
    /** 当前 Java 输出流（pause/destroy 时强制关闭） */
    this._activeOs = null;
    /** 网络切换标记（网络回调中设置，重试时用于判断是否需要额外延迟） */
    this._networkSwitched = false;
    /** 软进度高水位（切网重试同片时不回退百分比） */
    this._softProgressHighWater = 0;
    /**
     * 网络切换后仍不可恢复时才置 true（分片重试耗尽）
     * 历史上曾在任意 WiFi↔流量切换时立刻 FAILED，避免 HttpURLConnection 僵尸连接闪退；
     * 现改为软中断 + abort + 重试当前分片（UTS / Connection:close 下可续传）。
     */
    this._networkSwitchFatal = false;

    /**
     * close/getResponseCode 的 JNI 阻塞标记
     * 为 true 时 pause/_forceCloseActiveConn 不得再关同一批 Java 流（双重 close → 闪退）
     * 阻塞结束后 Phase4 检测 PAUSED 再废弃分片
     */
    this._inJniBlocking = false;

    /* 超时监控相关状态 */
    /** 连续超时计数器 */
    this._consecutiveTimeoutCount = 0;
    /** 是否已触发网络警告 */
    this._networkWarningTriggered = false;
    /** Java HTTP 写入开始时间（用于检测超时） */
    this._writeStartTime = 0;

    /* FileSystemManager 实例（懒加载） */
    this._fs = null;
    this._fsChecked = false;

    /* 网络自适应配置 */
    /** 当前网络类型（wifi / 2g / 3g / 4g / 5g / unknown） */
    this._currentNetworkType = getCurrentNetworkTypeSync();
    /** 当前上传配置（根据网络类型动态调整） */
    this._currentUploadConfig = getUploadConfigByNetwork(this._currentNetworkType);
    /** 网络变化取消订阅函数 */
    this._unsubscribeNetwork = null;
  }

  // ==================== 公开 API ====================

  /** 开始上传（完整流程：init → 分片上传 → complete） */
  async start() {
    if (this.status === STATUS.UPLOADING) return;
    this.destroyed = false;
    /* 重置网络切换标记（每次 start 都是全新的上传会话） */
    this._networkSwitchFatal = false;
    this._networkSwitched = false;
    this._softProgressHighWater = 0;

    /* 异步二次确认网络类型（同步 API 可能返回 unknown）
     * 构造器中的 getCurrentNetworkTypeSync() 依赖 plus.android，
     * 这里用官方异步 API 再确认一次，确保 WiFi 能正确识别 */
    const asyncNetworkType = await getCurrentNetworkType();
    if (asyncNetworkType !== NETWORK_TYPE.UNKNOWN) {
      this._currentNetworkType = asyncNetworkType;
      this._currentUploadConfig = getUploadConfigByNetwork(this._currentNetworkType);
    }

    /* 订阅网络变化，动态调整上传配置 */
    this._subscribeNetworkChange();

    try {
      this._setState(STATUS.UPLOADING);

      /* 1. 初始化上传任务（或恢复已有任务） */
      const initData = await this._callInit();
      this.uploadId = String(initData.uploadId || '');
      this.directUpload = Boolean(initData.directUpload);
      this.uploadedParts = initData.uploadedParts || [];
      /* 会话锁定 partSize：续传跟已有分片；新传按开传网络；忽略后端推荐以免与策略冲突 */
      this.ossPartSize = resolveSessionPartSize({
        lockedPartSize: this.ossPartSize,
        uploadedParts: this.uploadedParts,
        networkType: this._currentNetworkType,
      });

      if (!this.uploadId) {
        throw new Error('初始化上传失败：未获得 uploadId');
      }

      console.log(
        `[OssVideoUpload] 初始化成功: uploadId=${this.uploadId}, ` +
        `totalSize=${this.totalSize}, partSize=${this.ossPartSize} (locked), ` +
        `network=${this._currentNetworkType}`,
      );

      /* 2. 进入分片上传循环 + complete */
      this._loopPromise = this._uploadLoop();
      const completeDone = await this._loopPromise;

      /* 3. 完成：complete 成功后一定触发 onSuccess（不受暂停状态影响） */
      if (completeDone && !this.destroyed) {
        this._setState(STATUS.COMPLETED);
        this.onSuccess({ uploadId: this.uploadId });
      }
    } catch (error) {
      /* 暂停导致的异常不视为失败 */
      if (this.status === STATUS.PAUSED) return;
      console.error('[OssVideoUpload] 上传失败:', error);
      this._setState(STATUS.FAILED);
      this.onError(error);
    }
  }

  /**
   * 仅执行分片上传+complete（跳过 init）
   * 用于 UploadVideo 已完成 init 后委托分片上传的场景
   * 调用前需手动设置 uploadId / ossPartSize / uploadedParts
   */
  async startUploadOnly() {
    if (this.status === STATUS.UPLOADING) return;
    this.destroyed = false;
    /* 重置网络切换标记（每次 start 都是全新的上传会话） */
    this._networkSwitchFatal = false;
    this._networkSwitched = false;
    /* 续传：高水位从已传 offset 起算，避免条从 0 再爬 */
    this._softProgressHighWater = this.totalSize > 0
      ? Math.min(99, Math.floor((this.currentOffset / this.totalSize) * 100))
      : 0;

    if (!this.uploadId) {
      throw new Error('startUploadOnly 需要预先设置 uploadId');
    }

    /* 异步确认网络类型（构造器中的同步检测可能返回 unknown）
     * start() 有同样的逻辑，但 Android 走 startUploadOnly 路径，需要补上 */
    const asyncNetworkType = await getCurrentNetworkType();
    if (asyncNetworkType !== NETWORK_TYPE.UNKNOWN) {
      this._currentNetworkType = asyncNetworkType;
      this._currentUploadConfig = getUploadConfigByNetwork(this._currentNetworkType);
    }

    /* 订阅网络变化（startUploadOnly 之前缺失，导致上传中网络切换无法自适应） */
    this._subscribeNetworkChange();

    try {
      this._setState(STATUS.UPLOADING);
      /* 调用方应已设 ossPartSize；此处再锁一次，禁止用切网后配置覆盖 */
      this.ossPartSize = resolveSessionPartSize({
        lockedPartSize: this.ossPartSize,
        uploadedParts: this.uploadedParts,
        networkType: this._currentNetworkType,
      }) || DEFAULT_PART_SIZE;
      console.log(
        `[OssVideoUpload] 开始分片上传（跳过init）: uploadId=${this.uploadId}, ` +
        `totalSize=${this.totalSize}, partSize=${this.ossPartSize} (locked), ` +
        `network=${this._currentNetworkType}`,
      );

      this._loopPromise = this._uploadLoop();
      const completeDone = await this._loopPromise;

      /* complete 成功后一定触发 onSuccess（不受暂停状态影响）
       * 修复：之前用 this.status === STATUS.UPLOADING 判断，
       * 如果 complete 成功后 status 被改为 PAUSED，会导致 onSuccess 不被调用 */
      if (completeDone && !this.destroyed) {
        this._setState(STATUS.COMPLETED);
        this.onSuccess({ uploadId: this.uploadId });
      }
    } catch (error) {
      /* 暂停导致的异常不视为失败 */
      if (this.status === STATUS.PAUSED) return;
      console.error('[OssVideoUpload] 上传失败:', error);
      this._setState(STATUS.FAILED);
      this.onError(error);
    }
  }

  /**
   * 暂停上传（返回 Promise，等待底层分片循环和 HTTP 连接真正停掉）
   * 调用方必须 await 此方法返回后才能 resume，否则会导致上传任务重叠闪退
   *
   * 【关键修复】执行顺序：setState(PAUSED) → 等待循环退出 → 关闭连接
   * 之前的问题：先 _forceCloseActiveConn() 关闭 Java 连接，写入循环的
   * closeAll() 也在关闭同一批 Java 对象 → 双重关闭 → native SIGSEGV 闪退。
   * 现在：写入循环检测到 PAUSED 后自行 closeAll()（关闭 + 清空实例引用），
   * 循环退出后 _forceCloseActiveConn() 发现实例引用全为 null → 直接跳过。
   *
   * @returns {Promise<void>}
   */
  async pause() {
    if (this.status !== STATUS.UPLOADING) return;
    this._setState(STATUS.PAUSED);
    this._abortCurrentTask();
    /* UTS 原生 PUT：立刻 disconnect，不卡 JS（收尾在后台 io 线程） */
    abortNativeOssPut();
    this._networkSwitchFatal = false;
    if (this._unsubscribeNetwork) {
      this._unsubscribeNetwork();
      this._unsubscribeNetwork = null;
    }

    /* 旧 plus.android JNI 阻塞期间：只标记暂停，禁止 forceClose（防双重 close 闪退） */
    if (this._inJniBlocking) {
      console.log('[OssVideoUpload] pause during JNI blocking — skip forceClose, wait loop drain');
      await this._waitForLoopDrain();
      return;
    }

    await this._waitForLoopDrain();
    await this._forceCloseActiveConn();
  }

  /**
   * 等待 _uploadLoop 真正退出
   * pause 导致的中断不当作错误抛出
   * @private
   */
  async _waitForLoopDrain() {
    if (this._loopPromise) {
      try {
        await this._loopPromise;
      } catch (e) {
        /* pause 导致的中断不算错误，静默处理 */
        console.log('[OssVideoUpload] loop drain interrupted (expected on pause):', e?.message || e);
      }
      this._loopPromise = null;
    }
  }

  /**
   * 强制关闭当前 Java HTTP 连接和输出通道（异步版本）
   * pause/destroy 时调用，防止 native 连接残留导致闪退
   * 
   * 【关键修复】关闭所有上传过程中持有的资源，包括：
   * - HTTP 连接 (_activeConn)
   * - 输出通道 (_activeChannel)
   * - 文件输入流 (_activeFis)
   * - 文件通道 (_activeFileChannel)
   * - 输出流 (_activeOs)
   * 
   * 【关键优化】使用 setTimeout 分片执行 close 操作，避免同步 Java 调用阻塞 UI 线程。
   * 每个 close 操作后都让出控制权，确保 UI 事件能被处理。
   * 
   * @private
   * @returns {Promise<void>}
   */
  async _forceCloseActiveConn() {
    /* JNI 阻塞期间禁止再关流（与 Phase3 竞态 → SIGSEGV） */
    if (this._inJniBlocking) {
      console.log('[OssVideoUpload] _forceCloseActiveConn skipped (JNI blocking)');
      return;
    }

    /* 先清空引用，防止其他地方再次使用这些连接 */
    const channel = this._activeChannel;
    const conn = this._activeConn;
    const fis = this._activeFis;
    const fileChannel = this._activeFileChannel;
    const os = this._activeOs;
    
    this._activeChannel = null;
    this._activeConn = null;
    this._activeFis = null;
    this._activeFileChannel = null;
    this._activeOs = null;

    /* 按依赖顺序关闭：先关闭通道/流，最后断开连接 */
    if (channel) {
      try { plus.android.invoke(channel, 'close'); } catch (_) {}
      await new Promise(r => setTimeout(r, 0));
    }
    if (fileChannel) {
      try { plus.android.invoke(fileChannel, 'close'); } catch (_) {}
      await new Promise(r => setTimeout(r, 0));
    }
    if (os) {
      try { plus.android.invoke(os, 'close'); } catch (_) {}
      await new Promise(r => setTimeout(r, 0));
    }
    if (fis) {
      try { plus.android.invoke(fis, 'close'); } catch (_) {}
      await new Promise(r => setTimeout(r, 0));
    }
    if (conn) {
      try { plus.android.invoke(conn, 'disconnect'); } catch (_) {}
    }
  }

  /**
   * 强制关闭当前 Java HTTP 连接和输出通道（同步版本，用于紧急情况）
   * 仅在无法使用 async 的场景调用（如 onUnmounted）
   * @private
   */
  _forceCloseActiveConnSync() {
    if (this._activeChannel) {
      try { plus.android.invoke(this._activeChannel, 'close'); } catch (_) {}
      this._activeChannel = null;
    }
    if (this._activeFileChannel) {
      try { plus.android.invoke(this._activeFileChannel, 'close'); } catch (_) {}
      this._activeFileChannel = null;
    }
    if (this._activeOs) {
      try { plus.android.invoke(this._activeOs, 'close'); } catch (_) {}
      this._activeOs = null;
    }
    if (this._activeFis) {
      try { plus.android.invoke(this._activeFis, 'close'); } catch (_) {}
      this._activeFis = null;
    }
    if (this._activeConn) {
      try { plus.android.invoke(this._activeConn, 'disconnect'); } catch (_) {}
      this._activeConn = null;
    }
  }

  /** 恢复上传 */
  async resume() {
    if (this.status !== STATUS.PAUSED) return;
    try {
      this.start();
    } catch (e) {
      this.onError(e);
    }
  }

  /** 终止/销毁（等待底层连接清理完毕，防止 native 残留闪退）
   *
   * 【关键修复】与 pause() 同理：先等循环退出再关闭资源，避免双重关闭。
   */
  async destroy() {
    if (this.destroyed) {
      console.log('[OssVideoUpload] destroy: 已销毁，跳过');
      return;
    }
    console.log('[OssVideoUpload] destroy: 开始清理');
    this.destroyed = true;
    this._abortCurrentTask();
    abortNativeOssPut();
    /* 取消网络变化监听 */
    if (this._unsubscribeNetwork) {
      this._unsubscribeNetwork();
      this._unsubscribeNetwork = null;
    }
    /* 先等待写入循环退出，再关闭残留资源（避免双重关闭） */
    await this._waitForLoopDrain();
    await this._forceCloseActiveConn();
    /* 只在非暂停状态下才切 IDLE（避免覆盖外部设置的 PAUSED 状态） */
    if (this.status !== STATUS.PAUSED) {
      this._setState(STATUS.IDLE);
    }
    console.log('[OssVideoUpload] destroy: 清理完成');
  }

  /** 获取当前状态 */
  getStatus() {
    return this.status;
  }

  // ==================== 内部方法：FileSystemManager ====================

  /** 获取 FileSystemManager 实例（可能返回 null） */
  _getFs() {
    if (!this._fsChecked) {
      this._fsChecked = true;
      try {
        if (typeof uni.getFileSystemManager === 'function') {
          this._fs = uni.getFileSystemManager();
          console.log('[OssVideoUpload] FileSystemManager 获取成功');
        } else {
          console.warn('[OssVideoUpload] uni.getFileSystemManager 不可用');
          this._fs = null;
        }
      } catch (e) {
        console.warn('[OssVideoUpload] 获取 FileSystemManager 失败:', e?.message || e);
        this._fs = null;
      }
    }
    return this._fs;
  }

  // ==================== 内部方法：初始化 ====================

  /** 调用后端 init 接口 */
  async _callInit() {
    const response = await http.post(
      urls.videoUpload.init,
      {
        fileName: this.fileName,
        fileMd5: this.fileMd5,
        totalSize: this.totalSize,
        diseaseCode: this.diseaseCode,
        uploadType: this.uploadType,
        duration: this.duration,
        resolution: this.resolution,
        format: this.format,
      },
      { custom: { catch: true } },
    );
    return response?.result || response || {};
  }

  // ==================== 内部方法：分片上传主循环 ====================

  /**
   * 分片上传主循环
   * @returns {Promise<boolean>} 是否成功调用了 complete（true=complete 已成功）
   */
  async _uploadLoop() {
    const partSize = this.ossPartSize;
    const totalParts = Math.ceil(this.totalSize / partSize);

    /* 已上传的分片集合（断点续传跳过） */
    const skipSet = new Set((this.uploadedParts || []).map((p) => p.partNumber));

    /* 从第一个未完成的分片开始 */
    let startPartNumber = 1;
    for (let pn = 1; pn <= totalParts; pn++) {
      if (!skipSet.has(pn)) {
        startPartNumber = pn;
        break;
      }
      /* 已完成的分片同步 offset */
      this.currentOffset = Math.min(pn * partSize, this.totalSize);
    }

    console.log(
      `[OssVideoUpload] 开始分片上传: totalParts=${totalParts}, ` +
      `skipCount=${skipSet.size}, startPart=${startPartNumber}, ` +
      `filePath=${this.filePath}`,
    );

    for (let partNumber = startPartNumber; partNumber <= totalParts; partNumber++) {
      /* 检查终止/暂停 */
      if (this.destroyed) throw new Error('上传已终止');
      if (this.status === STATUS.PAUSED) return false;

      /* 【关键】网络不可恢复（分片重试已耗尽）才终断整个循环 */
      if (this._networkSwitchFatal) {
        console.warn('[OssVideoUpload] 网络已不可恢复，终止分片循环');
        throw new Error('Network switched, upload terminated');
      }

      /* 跳过已上传的分片 */
      if (skipSet.has(partNumber)) continue;

      const offset = (partNumber - 1) * partSize;
      const size = Math.min(partSize, this.totalSize - offset);

      /* 带重试的上传单分片 */
      await this._uploadPartWithRetry(partNumber, offset, size);

      /* 暂停时退出循环，不更新进度 */
      if (this.status === STATUS.PAUSED || this.destroyed) return false;

      /* 更新进度 */
      this.currentOffset = offset + size;
      this._emitProgress();
    }

    /* 全部分片完成，直接调用 complete（无延迟） */
    if (!this.destroyed && this.status === STATUS.UPLOADING) {
      console.log('[OssVideoUpload] 所有分片上传完成，调用 complete...');
      await this._callCompleteWithRetry();
      /* complete 成功，返回 true 让上层知道可以触发 onSuccess */
      return true;
    }
    return false;
  }

  /**
   * 带重试的单分片上传
   *
   * 网络切换 / 连接中断：软中断后重试同一 part（OSS multipart 允许同 partNumber 覆盖）。
   * 仅重试耗尽后才 FAILED。
   */
  async _uploadPartWithRetry(partNumber, offset, size) {
    let lastError = null;
    /* 重试次数 / 间隔读当前上传配置（切网后会更新）；模块常量仅兜底 */
    const cfg = this._currentUploadConfig || {};
    const maxPartRetry = Number(cfg.maxPartRetry) >= 0 ? Number(cfg.maxPartRetry) : MAX_PART_RETRY;
    const partRetryDelays = Array.isArray(cfg.partRetryDelays) && cfg.partRetryDelays.length
      ? cfg.partRetryDelays
      : PART_RETRY_DELAYS;

    for (let attempt = 0; attempt <= maxPartRetry; attempt++) {
      if (this.destroyed || this.status === STATUS.PAUSED) break;
      if (this._networkSwitchFatal) {
        console.warn(`[OssVideoUpload] part=${partNumber} 网络已判定不可恢复，放弃重试`);
        break;
      }

      try {
        await this._uploadSinglePart(partNumber, offset, size);
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log(`[OssVideoUpload] part=${partNumber} 因暂停/销毁未完成，不记为成功`);
          return;
        }
        this._networkSwitched = false;
        console.log(`[OssVideoUpload] ✅ part=${partNumber}/${Math.ceil(this.totalSize / this.ossPartSize)} 成功`);
        return;
      } catch (err) {
        lastError = err;

        const isNetworkInterrupt =
          err?.isNetworkSwitch === true ||
          err?.message?.includes('Network changed') ||
          err?.message?.includes('Network switch') ||
          err?.message?.includes('Network interrupt');

        console.warn(
          `[OssVideoUpload] ⚠️ part=${partNumber} 失败 (${attempt + 1}/${maxPartRetry + 1}):`,
          err?.message || err,
          isNetworkInterrupt ? '(network interrupt → retry)' : '',
        );

        if (attempt < maxPartRetry && !this.destroyed && this.status === STATUS.UPLOADING) {
          /* 切网后给新链路一点稳定时间，再重拉预签名并重传本分片 */
          const baseDelay = partRetryDelays[attempt] || 5000;
          const delay = isNetworkInterrupt ? Math.max(baseDelay, 2000) : baseDelay;
          this._networkSwitched = false;
          console.log(`[OssVideoUpload] 等待 ${delay}ms 后重试 part=${partNumber}...`);
          await this._sleep(delay);
          continue;
        }
      }
    }
    if (this.status === STATUS.PAUSED) return;

    /* 重试耗尽：对客户仍只展示 Upload failed；标记不可再盲重试 */
    this._networkSwitchFatal = true;
    throw lastError || new Error(`Part ${partNumber} upload failed after retries`);
  }

  /**
   * 上传单个分片的完整流程
   * 1. 获取预签名 URL
   * 2. Android：优先 UTS 后台线程 PUT（close/getResponseCode 不卡 JS）；
   *    无自定义基座时降级 plus.android 同步 JNI
   * 3. 其他平台（H5/iOS）：读取分片为 ArrayBuffer → uni.request PUT
   */
  async _uploadSinglePart(partNumber, offset, size) {
    /* 1. 获取 OSS 预签名 URL */
    const signedUrl = await this._fetchPartUrl(partNumber);

    /* 获取 URL 期间可能被 pause/destroy，检查后提前退出，避免创建无谓的 HTTP 连接 */
    if (this.status === STATUS.PAUSED || this.destroyed) {
      console.log(`[OssVideoUpload] part=${partNumber} 在获取URL后被中断（pause/destroy）`);
      return;
    }

    /* 2. Android：UTS 原生异步 PUT → 降级 plus.android */
    if (this._isAndroid()) {
      if (isNativeOssPutAvailable()) {
        try {
          await this._uploadPartByNativeUts(signedUrl, offset, size);
          return;
        } catch (err) {
          /* 标准基座无 UTS 插件：本分片立刻降级，后续分片不再尝试 UTS */
          if (err?.baseMissing) {
            disableNativeOssPut(err?.message);
            console.warn('[OssVideoUpload] UTS 基座不可用，本分片降级 plus.android');
            await this._uploadPartByJavaHttp(signedUrl, offset, size);
            return;
          }
          throw err;
        }
      }
      console.warn('[OssVideoUpload] UTS put 不可用，降级 plus.android（收尾仍可能短卡 UI）');
      await this._uploadPartByJavaHttp(signedUrl, offset, size);
      return;
    }

    /* 3. 其他平台（H5/iOS）：读取分片为 ArrayBuffer → uni.request PUT */
    const chunkData = await this._readChunkByFsm(offset, size);
    if (!chunkData || chunkData.byteLength === 0) {
      throw new Error('读取分片数据为空');
    }
    await this._putToOss(signedUrl, chunkData);
  }

  /** 判断当前是否 Android App 环境 */
  _isAndroid() {
    try {
      return uni.getSystemInfoSync().platform === 'android';
    } catch (e) {
      return false;
    }
  }

  // ==================== 内部方法：接口请求 ====================

  /** 获取分片上传预签名 URL */
  async _fetchPartUrl(partNumber) {
    const response = await http.get(
      urls.videoUpload.partUrl,
      { uploadId: this.uploadId, partNumber },
      { custom: { catch: true } },
    );
    const data = response?.result || response || {};
    const url = data.uploadUrl;
    if (!url) {
      throw new Error(`获取 part=${partNumber} 的 OSS URL 失败`);
    }
    return url;
  }

  /** 调用后端 complete 接口（带重试） */
  async _callCompleteWithRetry() {
    let lastError = null;
    for (let attempt = 0; attempt <= MAX_COMPLETE_RETRY; attempt++) {
      try {
        console.log(`[OssVideoUpload] complete 尝试 ${attempt + 1}/${MAX_COMPLETE_RETRY + 1}`);
        const result = await this._callComplete();

        /* 检查后端返回的状态 */
        const uploadStatus = Number(result.uploadStatus);
        const checkResult = Number(result.checkResult);
        if (uploadStatus === 3 || checkResult === 2) {
          throw new Error(result.failReason || 'Video upload verification failed');
        }

        console.log('[OssVideoUpload] ✅ complete 成功');
        return result;
      } catch (error) {
        lastError = error;
        console.warn(`[OssVideoUpload] complete 失败 (${attempt + 1}):`, error?.message || error);
        if (attempt < MAX_COMPLETE_RETRY) {
          await this._sleep(COMPLETE_RETRY_DELAY);
        }
      }
    }
    throw lastError || new Error('complete 接口调用失败');
  }

  /** 单次调用 complete 接口 */
  async _callComplete() {
    const url = `${urls.videoUpload.complete}?uploadId=${encodeURIComponent(this.uploadId)}`;
    const response = await http.post(url, {}, { custom: { catch: true } });
    return response?.result || response || {};
  }

  // ==================== 内部方法：文件读取 ====================

  /**
   * 读取文件分片为 ArrayBuffer
   *
   * 策略：
   *   1. FileSystemManager.readFile(position, length) — 优先（iOS/小程序/部分 Android）
   *   2. Java 原生 API — Android FSM 不可用时（transferTo 切片 + FileInputStream 读取）
   *
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} length - 读取长度（字节）
   * @returns {Promise<ArrayBuffer>} 分片二进制数据
   */
  async _readChunkByFsm(offset, length) {
    /* 方案1：尝试 FileSystemManager */
    const fs = this._getFs();
    if (fs) {
      try {
        return await this._readChunkByFSM(offset, length);
      } catch (e) {
        console.warn('[OssVideoUpload] FSM 读取失败，降级到 Java API:', e?.message);
      }
    }

    /* 方案2：Java 原生 API（Android 端） */
    console.log('[OssVideoUpload] 使用 Java 原生 API 读取文件分片');
    return this._readChunkByJava(offset, length);
  }

  /** FileSystemManager 精确切片读取 */
  _readChunkByFSM(offset, length) {
    const fs = this._getFs();
    return new Promise((resolve, reject) => {
      fs.readFile({
        filePath: this.filePath,
        position: offset,
        length: length,
        success: (res) => {
          if (res.data) {
            resolve(res.data);
          } else {
            reject(new Error(`FSM 读取返回空数据: offset=${offset}, length=${length}`));
          }
        },
        fail: (err) => {
          reject(new Error(`FSM_FAIL: ${err?.errMsg || 'unknown'}`));
        },
      });
    });
  }

  /**
   * Java 原生 API 读取文件分片（分块读取方案）
   *
   * 流程：
   *   1. FileChannel.map 内存映射源文件分片 → destChannel.write 写入临时文件
   *      （使用 map 代替 transferTo，transferTo 在部分 Android 设备上返回 0 字节）
   *   2. FileInputStream + 64KB 缓冲分块读取临时文件 — 避免 fis.read(大Array) 返回0 和 plus.io 卡住
   *   3. 删除临时文件
   *
   * 为什么不用 plus.io.FileReader：
   *   plus.io.resolveLocalFileSystemURL 读取 Java 创建的临时文件时会卡住（回调不触发）
   *
   * 为什么不用 fis.read(new Array(5MB))：
   *   JS Array 超过 Java 桥接限制时 fis.read() 返回 0
   *   但用 64KB 小数组分块读取没有这个问题
   *
   * @param {number} offset - 源文件起始偏移量
   * @param {number} length - 分片大小
   * @returns {Promise<ArrayBuffer>}
   */
  _readChunkByJava(offset, length) {
    return new Promise((resolve, reject) => {
      let fis = null;
      let fos = null;
      let tempPath = '';
      try {
        const File = plus.android.importClass('java.io.File');
        const srcFile = new File(this.filePath);

        if (!srcFile.exists()) {
          reject(new Error(`源文件不存在: ${this.filePath}`));
          return;
        }

        const srcSize = srcFile.length();

        /* Step 1: transferTo 零拷贝切片到临时文件 */
        const FileInputStream = plus.android.importClass('java.io.FileInputStream');
        fis = new FileInputStream(srcFile);
        plus.android.importClass(fis);

        const srcChannel = fis.getChannel();
        plus.android.importClass(srcChannel);

        /* 在缓存目录创建临时分片文件 */
        const mainActivity = plus.android.runtimeMainActivity();
        const cacheDir = plus.android.invoke(mainActivity, 'getExternalCacheDir');
        const tempName = `oss_${this.uploadId || 'u'}_${offset}_${Date.now()}.tmp`;
        const tempFile = new File(cacheDir, tempName);
        tempPath = tempFile.getAbsolutePath();

        const FileOutputStream = plus.android.importClass('java.io.FileOutputStream');
        fos = new FileOutputStream(tempFile);
        plus.android.importClass(fos);

        const destChannel = fos.getChannel();
        plus.android.importClass(destChannel);

        /* 内存映射切片：用 FileChannel.map 代替 transferTo
         * transferTo 在部分 Android 设备上返回 0 字节（不兼容）
         * map 方式与 MD5 计算使用相同的文件读取方式，已验证可用 */
        const intOffset = (offset) | 0;
        const intLength = (length) | 0;
        const FileChannelCls = plus.android.importClass('java.nio.channels.FileChannel');
        const mapMode = FileChannelCls.MapMode.READ_ONLY;
        const mappedBuffer = srcChannel.map(mapMode, intOffset, intLength);
        plus.android.importClass(mappedBuffer);
        const transferred = destChannel.write(mappedBuffer);

        /* 强制刷新并关闭所有通道 */
        destChannel.force(true);
        destChannel.close();
        srcChannel.close();
        fos.close();
        fis.close();
        fis = null;
        fos = null;

        /* 验证临时文件 */
        const tempFileReader = new File(tempPath);
        const fileLen = tempFileReader.length();

        if (fileLen <= 0) {
          reject(new Error(
            `临时文件为空(期望${length}字节): ${tempPath}, ` +
            `srcSize=${srcSize}, offset=${intOffset}, reqLen=${intLength}, transferred=${transferred}`
          ));
          return;
        }

        /* Step 2: 用 64KB 分块读取临时文件（避免大数组问题和 plus.io 卡住）
         * plus.android 桥接层对 64KB 以下的 JS Array 能正确传回 Java byte[] 数据 */
        fis = new FileInputStream(tempFileReader);
        plus.android.importClass(fis);

        const result = new Uint8Array(fileLen);
        const CHUNK_BUF_SIZE = 65536; /* 64KB */
        let readOffset = 0;
        let totalRead = 0;

        while (readOffset < fileLen) {
          const remaining = fileLen - readOffset;
          const bufSize = Math.min(CHUNK_BUF_SIZE, remaining);

          /* 用小数组充当 Java byte[]（64KB 足够小，桥接层能正确处理） */
          const buf = new Array(bufSize);
          const readLen = fis.read(buf);

          if (readLen <= 0) break;

          /* 拷贝到 result */
          for (let i = 0; i < readLen; i++) {
            result[readOffset + i] = buf[i];
          }

          readOffset += readLen;
          totalRead += readLen;
        }

        fis.close();
        fis = null;

        if (totalRead !== fileLen) {
          reject(new Error(
            `分块读取不完整: 期望${fileLen}字节, 实际${totalRead}字节, 路径=${tempPath}`
          ));
          return;
        }

        /* 数据验证：检查桥接层是否正确传回了 byte 数据
         * 如果桥接层未传回数据，buf[i] 会是 undefined，Uint8Array 会转为 0，
         * result 中所有字节都是 0。检查非全零以确认数据有效。 */
        let nonZeroCount = 0;
        const checkLen = Math.min(result.length, 1024);
        for (let i = 0; i < checkLen; i++) {
          if (result[i] !== 0) { nonZeroCount++; break; }
        }
        if (nonZeroCount === 0 && fileLen > 100) {
          /* MP4 文件头部不会全是 0，如果全零说明桥接层没传回数据 */
          console.warn(`[OssVideoUpload] ⚠️ 读取数据可能全为零（桥接层未传回 byte 数据）: fileLen=${fileLen}`);
          reject(new Error('Java 桥接层未正确传回文件数据（全零），请使用 Java HTTP 方式上传'));
          return;
        }

        console.log(`[OssVideoUpload] Java 分块读取完成: ${totalRead}字节 (${Math.ceil(fileLen / CHUNK_BUF_SIZE)}块)`);

        /* Step 3: 清理临时文件 */
        try { if (tempFileReader.exists()) tempFileReader.delete(); } catch (_) {}

        resolve(result.buffer);
      } catch (e) {
        console.error('[OssVideoUpload] _readChunkByJava 异常:', e?.message || e, e);
        if (fis) { try { fis.close(); } catch (_) {} }
        if (fos) { try { fos.close(); } catch (_) {} }
        if (tempPath) {
          try {
            const F = plus.android.importClass('java.io.File');
            const t = new F(tempPath);
            if (t.exists()) t.delete();
          } catch (_) {}
        }
        reject(new Error(`Java 文件读取失败: ${e.message || e}`));
      }
    });
  }

  // ==================== 内部方法：OSS 上传 ====================

  /**
   * UTS 原生后台线程 PUT（推荐 Android 路径）
   * close/getResponseCode 在 io 线程，JS 不冻结；pause → abortNativeOssPut 立刻 disconnect
   */
  async _uploadPartByNativeUts(signedUrl, offset, size) {
    if (this.status === STATUS.PAUSED || this.destroyed) {
      console.log('[OssVideoUpload] UTS PUT 跳过（已暂停/销毁）');
      return;
    }

    const config = this._currentUploadConfig;
    const intOffset = (offset) | 0;
    const intSize = (size) | 0;
    const startNetworkType = this._currentNetworkType;
    this._networkSwitched = false;
    const readTimeoutMs = config?.partUploadTimeout || 80 * 1000;

    console.log(
      `[OssVideoUpload] UTS native PUT: offset=${intOffset}, size=${intSize}, ` +
      `network=${this._currentNetworkType}, readTimeout=${readTimeoutMs / 1000}s, ` +
      `url=${signedUrl.substring(0, 120)}...`,
    );

    try {
      const result = await putOssPartAsync({
        filePath: this.filePath,
        offset: intOffset,
        size: intSize,
        url: signedUrl,
        connectTimeout: 30000,
        /* 与外层单片超时对齐，避免底层 60s / 外层 80～90s 错位 */
        readTimeout: readTimeoutMs,
        writeChunkSize: config.writeChunkSize || 32768,
        progressInterval: config.logInterval || 262144,
        onProgress: (p) => {
          if (this.status === STATUS.PAUSED || this.destroyed) return;
          const softUploaded = intOffset + (p?.transferred || 0);
          const softProgress = this.totalSize > 0
            ? Math.min(99, Math.floor((softUploaded / this.totalSize) * 100))
            : 0;
          /* 软进度高水位：切网重试同片时不向回调回退 */
          this._softProgressHighWater = Math.max(
            Number(this._softProgressHighWater || 0),
            softProgress,
          );
          try {
            this.onProgress({
              uploadedSize: softUploaded,
              totalSize: this.totalSize,
              progress: this._softProgressHighWater,
              uploadId: this.uploadId,
            });
          } catch (_) {}
        },
      });

      /* 返回后若已暂停：废弃分片（resume 同 part 重传，OSS 允许覆盖） */
      if (this.status === STATUS.PAUSED || this.destroyed) {
        console.log('[OssVideoUpload] UTS PUT 完成后检测到暂停/销毁，废弃当前分片');
        return;
      }

      const code = result?.statusCode ?? 0;
      if (code >= 200 && code < 300) {
        /* PUT 已成功落 OSS：即使中途切网也认本分片，勿因 networkType 变化丢弃 */
        this._consecutiveTimeoutCount = 0;
        if (this._currentNetworkType !== startNetworkType) {
          console.log(
            `[OssVideoUpload] UTS PUT 成功但期间网络变化 ${startNetworkType}→${this._currentNetworkType}，仍接受本分片`,
          );
        }
        console.log(
          `[OssVideoUpload] UTS PUT 成功: ${code}, transferred=${result?.transferred}`,
        );
        return;
      }
      throw new Error(`OSS PUT HTTP ${code}`);
    } catch (err) {
      if (this.status === STATUS.PAUSED || this.destroyed) {
        console.log(
          '[OssVideoUpload] UTS PUT aborted/paused:',
          err?.message || err,
        );
        return;
      }
      /* 切网 abort：仍在 UPLOADING，必须抛可重试错误，禁止 silent return 误记成功 */
      if (err?.aborted || this._networkSwitched) {
        const soft = new Error(
          `Network interrupt during UTS PUT (${startNetworkType} → ${this._currentNetworkType})`,
        );
        soft.isNetworkSwitch = true;
        throw soft;
      }
      if (err?.baseMissing) {
        throw err;
      }
      if (err?.isNetworkSwitch || this._networkSwitchFatal) {
        throw err;
      }
      console.warn('[OssVideoUpload] UTS PUT 失败:', err?.message || err);
      throw new Error(`UTS OSS PUT failed: ${err?.message || err}`);
    }
  }

  /**
   * 纯 Java HTTP 上传（async 版本）— UTS 不可用时的降级路径
   *
   * 【关键】在写入循环中定期 await 让出主线程，
   * 否则 Java 阻塞调用会卡住整个 JS 运行时，导致 UI 无响应、暂停按钮无效。
   *
   * @param {string} signedUrl - OSS 预签名 PUT URL
   * @param {number} offset - 源文件起始偏移量
   * @param {number} size - 分片大小
   */
  async _uploadPartByJavaHttp(signedUrl, offset, size) {
    /* 进入前检查 */
    if (this.status === STATUS.PAUSED || this.destroyed) {
      console.log('[OssVideoUpload] Java HTTP PUT 跳过（已暂停/销毁）');
      return;
    }

    /* 记录开始时的网络类型，用于写入完成后检测网络是否切换
     * 网络切换后 TCP 连接已断，flush()/getResponseCode() 会 native 崩溃 */
    const startNetworkType = this._currentNetworkType;

    const intOffset = (offset) | 0;
    const intSize = (size) | 0;
    const javaReadTimeoutMs =
      this._currentUploadConfig?.partUploadTimeout || 80 * 1000;
    let fis = null;
    let conn = null;
    let os = null;
    let writableChannel = null;
    let fileChannel = null;

    /** 关闭所有 Java 资源（异步版本，每个 close 后让出控制权）
     *
     * 【关键修复】清空所有实例引用，防止 _forceCloseActiveConn() 双重关闭。
     * 之前只清了 _activeConn/_activeChannel，遗漏了 _activeOs/_activeFis/_activeFileChannel，
     * 导致 _forceCloseActiveConn() 重复关闭 os/fis/fileChannel → native 闪退。
     */
    const closeAll = async () => {
      /* 先清空所有实例引用，防止 _forceCloseActiveConn() 双重关闭 */
      this._activeConn = null;
      this._activeChannel = null;
      this._activeOs = null;
      this._activeFis = null;
      this._activeFileChannel = null;
      
      if (writableChannel) { 
        try { plus.android.invoke(writableChannel, 'close'); } catch (_) {} 
        writableChannel = null;
        /* 每个 close 后让出控制权，让 UI 事件被处理 */
        await new Promise(r => setTimeout(r, 0));
      }
      if (fileChannel) { 
        try { plus.android.invoke(fileChannel, 'close'); } catch (_) {} 
        fileChannel = null;
        await new Promise(r => setTimeout(r, 0));
      }
      if (os) { 
        try { plus.android.invoke(os, 'close'); } catch (_) {} 
        os = null;
        await new Promise(r => setTimeout(r, 0));
      }
      if (fis) { 
        try { plus.android.invoke(fis, 'close'); } catch (_) {} 
        fis = null;
        await new Promise(r => setTimeout(r, 0));
      }
      if (conn) { 
        try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} 
        conn = null;
      }
    };

    try {

      /* 【网络切换标记】每次新建连接时重置，让回调重新设置 */
      this._networkSwitched = false;

      /* 1. 创建 HttpURLConnection */
      const URL = plus.android.importClass('java.net.URL');
      const url = new URL(signedUrl);
      conn = url.openConnection();
      plus.android.importClass(conn);
      this._activeConn = conn;

      conn.setRequestMethod('PUT');
      conn.setDoOutput(true);
      conn.setDoInput(true);
      conn.setRequestProperty('Content-Type', '');
      /* 【关键】禁用 HTTP keep-alive，防止网络切换后 Android 连接池复用死连接
       *
       * 问题场景：WiFi→5G切换时，当前TCP连接绑定在旧WiFi接口上，
       * 连接断开后disconnect()。但Android的HttpURLConnection内部维护一个
       * keep-alive连接池（按host:port索引），下次openConnection到同一OSS域名时，
       * 可能从池中返回已断开的"僵尸"连接。
       * 僵尸连接上：writableChannel.write()不抛异常（数据进socket发送缓冲区），
       * 但close()/getResponseCode()访问底层死socket → SIGSEGV native crash。
       *
       * 设置 Connection: close 告诉服务器和Android不要复用此连接 */
      conn.setRequestProperty('Connection', 'close');
      conn.setFixedLengthStreamingMode(intSize);
      conn.setConnectTimeout(30000);
      /* readTimeout：与外层 partUploadTimeout 对齐；UTS 优先，此为 plus.android 降级 */
      conn.setReadTimeout(javaReadTimeoutMs);
      conn.setInstanceFollowRedirects(false);
      conn.setUseCaches(false);

      console.log(`[OssVideoUpload] Java HTTP PUT: offset=${intOffset}, size=${intSize}, url=${signedUrl.substring(0, 120)}...`);

      /* 在设置连接属性后让出控制权，让 UI 事件有机会被处理 */
      await new Promise(r => setTimeout(r, 0));
      if (this.status === STATUS.PAUSED || this.destroyed) {
        console.log('[OssVideoUpload] Java HTTP PUT 连接建立后被中断（pause/destroy）');
        await closeAll();
        return;
      }
      /* 切网软中断：关闭本连接并抛可重试错误（勿进 getResponseCode，避免死连接闪退） */
      if (this._networkSwitched || this._networkSwitchFatal) {
        console.log('[OssVideoUpload] Java HTTP PUT 连接建立后检测到网络切换，准备重试分片');
        await closeAll();
        const e = new Error('Network interrupt during upload setup');
        e.isNetworkSwitch = true;
        throw e;
      }

      /* 2. 获取输出流 */
      os = conn.getOutputStream();
      plus.android.importClass('java.io.OutputStream');
      const Channels = plus.android.importClass('java.nio.channels.Channels');
      writableChannel = Channels.newChannel(os);
      plus.android.importClass(writableChannel);
      this._activeChannel = writableChannel;
      this._activeOs = os;  // 【关键修复】存储输出流引用，供 pause 时关闭

      /* 3. 内存映射文件 */
      const FileInputStream = plus.android.importClass('java.io.FileInputStream');
      const File = plus.android.importClass('java.io.File');
      const srcFile = new File(this.filePath);
      fis = new FileInputStream(srcFile);
      plus.android.importClass(fis);
      fileChannel = fis.getChannel();
      plus.android.importClass(fileChannel);
      this._activeFis = fis;         // 【关键修复】存储文件输入流引用，供 pause 时关闭
      this._activeFileChannel = fileChannel;  // 【关键修复】存储文件通道引用，供 pause 时关闭

      const FileChannelCls = plus.android.importClass('java.nio.channels.FileChannel');
      const mapMode = FileChannelCls.MapMode.READ_ONLY;
      const mappedBuffer = fileChannel.map(mapMode, intOffset, intSize);
      plus.android.importClass(mappedBuffer);

      /* 在进入写入循环前让出控制权，让 UI 事件有机会被处理
       * 之前的 Java 同步调用（创建连接、映射文件）可能阻塞了 UI 线程，
       * 用户可能在这期间点击了暂停按钮，需要让事件循环处理这些事件 */
      await new Promise(r => setTimeout(r, 0));

      /* 再次检查暂停状态（用户可能在 await 期间点击了暂停） */
      if (this.status === STATUS.PAUSED || this.destroyed) {
        console.log('[OssVideoUpload] Java HTTP PUT 在写入前被中断（pause/destroy）');
        await closeAll();
        return;
      }

      /* 4. 写入循环（根据当前网络配置动态调整 buffer；不改已锁定的 ossPartSize）
       *
       * 【配置说明】（config 在分片开始时快照，整个分片不变）
       * - WiFi: writeChunkSize=128KB, flush/log≈512KB
       * - 流量: writeChunkSize=8KB, flush/log≈64KB
       */
      const config = this._currentUploadConfig;
      const WRITE_CHUNK_SIZE = config.writeChunkSize;
      const LOG_INTERVAL = config.logInterval;
      const JAVA_UPLOAD_TIMEOUT = config.partUploadTimeout;
      const FLUSH_INTERVAL = config.flushInterval || 64 * 1024;
      
      console.log(
        `[OssVideoUpload] 写入配置: 网络=${this._currentNetworkType}, ` +
        `writeChunk=${WRITE_CHUNK_SIZE/1024}KB, log=${LOG_INTERVAL/1024}KB, ` +
        `flush=${FLUSH_INTERVAL/1024}KB, timeout=${JAVA_UPLOAD_TIMEOUT/1000}s`
      );
      
      let transferred = 0;
      
      let nextLogPoint = LOG_INTERVAL;       // 下次打印日志的阈值
      let nextFlushPoint = FLUSH_INTERVAL;   // 下次 flush 的阈值
      
      /* 记录写入开始时间，用于检测超时 */
      this._writeStartTime = Date.now();

      while (mappedBuffer.hasRemaining()) {
        /* 【写入前检查】每次写入前检查暂停状态
         * 如果用户在上一次让出期间点击了暂停，立即退出 */
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log('[OssVideoUpload] Java HTTP 写入前检测到暂停，退出循环');
          await closeAll();
          return;
        }
        
        /* 限制单次写入大小 */
        const remaining = mappedBuffer.remaining();
        const writeSize = Math.min(remaining, WRITE_CHUNK_SIZE);
        
        /* 设置写入限制：通过调整 buffer 的 limit 来限制写入量 */
        const oldLimit = mappedBuffer.limit();
        mappedBuffer.limit(mappedBuffer.position() + writeSize);
        
        /* 【注意】writableChannel.write() 是 Java 同步调用，会阻塞 JS 线程
         * 16KB 在网络正常时约 100-300ms，网络慢时可能 500ms-2s */
        const written = writableChannel.write(mappedBuffer);
        mappedBuffer.limit(oldLimit); // 恢复原来的 limit
        
        if (written <= 0) break;
        transferred += written;

        /* 【关键修复】每次写入后立即让出控制权，让 UI 事件能被及时处理
         * 这样即使单次写入需要 1-2 秒，用户也能在下一次写入开始前响应点击 */
        await new Promise(r => setTimeout(r, 0));
        
        /* 让出后立即检查暂停状态（响应更快） */
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log('[OssVideoUpload] Java HTTP 写入被中断（让出后检测到暂停）');
          await closeAll();
          return;
        }
        /* 切网：写到一半的连接不可靠，丢弃本片重试，勿继续 close/getResponseCode */
        if (this._networkSwitched || this._networkSwitchFatal) {
          console.log('[OssVideoUpload] Java HTTP 写入被中断（网络切换），准备重试分片');
          await closeAll();
          const e = new Error('Network interrupt during write loop');
          e.isNetworkSwitch = true;
          throw e;
        }

        /* 检查写入超时 —— 如果整个分片上传耗时超过阈值，立即中断 */
        const writeElapsed = Date.now() - this._writeStartTime;
        if (writeElapsed > JAVA_UPLOAD_TIMEOUT) {
          console.warn(`[OssVideoUpload] Java HTTP 写入超时: ${writeElapsed}ms > ${JAVA_UPLOAD_TIMEOUT}ms`);
          this._consecutiveTimeoutCount++;
          console.warn(`[OssVideoUpload] 连续超时次数: ${this._consecutiveTimeoutCount}/${CONSECUTIVE_TIMEOUT_THRESHOLD}`);
          
          /* 关闭连接并中断 */
          await closeAll();
          
          /* 检查是否需要触发网络警告 —— 先自动终止，再弹窗 */
          if (this._consecutiveTimeoutCount >= CONSECUTIVE_TIMEOUT_THRESHOLD && !this._networkWarningTriggered) {
            this._networkWarningTriggered = true;
            this._writeStartTime = 0;
            console.warn('[OssVideoUpload] 连续超时达到阈值，自动终止上传进程');
            
            /* 设置为失败状态（但不是 destroyed，允许重新上传） */
            this._setState(STATUS.FAILED);
            
            /* 进程已终止后，再触发回调显示弹窗 */
            this.onNetworkWarning({
              consecutiveTimeoutCount: this._consecutiveTimeoutCount,
              message: 'The network is too unstable. Please try again later.',
              isAutoTerminated: true,
              canRetry: true,
            });
          }
          
          /* 抛出超时错误 */
          const timeoutError = new Error(`Java HTTP upload timeout after ${writeElapsed}ms`);
          timeoutError.isTimeout = true;
          throw timeoutError;
        }

        /* 每累计写入 LOG_INTERVAL 打印一次进度日志，并软刷新 UI 进度（未确认成功前） */
        if (transferred >= nextLogPoint) {
          nextLogPoint += LOG_INTERVAL;
          console.log(`[OssVideoUpload] Java HTTP 写入进度: ${transferred}/${intSize} 字节 (${Math.floor(transferred/intSize*100)}%)`);
          const softUploaded = intOffset + transferred;
          const softProgress = this.totalSize > 0
            ? Math.min(99, Math.floor((softUploaded / this.totalSize) * 100))
            : 0;
          this._softProgressHighWater = Math.max(
            Number(this._softProgressHighWater || 0),
            softProgress,
          );
          try {
            this.onProgress({
              uploadedSize: softUploaded,
              totalSize: this.totalSize,
              progress: this._softProgressHighWater,
              uploadId: this.uploadId,
            });
          } catch (_) {}
        }

        /* 【关键修复 v8】每累计写入 FLUSH_INTERVAL 调一次 os.flush()
         *
         * 根因：setFixedLengthStreamingMode(N) 下，writableChannel.write() 只把数据
         * 写进 HttpURLConnection 内部缓冲区→socket发送缓冲区，不代表数据到达服务器。
         * 写入100%后 close()+getResponseCode() 才真正flush+等服务器响应，5G下1MB卡10-25s。
         *
         * 修复：写入过程中周期性调 os.flush()，推动数据从Java缓冲区→socket缓冲区→TCP管道。
         * - os.flush() 是本地操作（内存→内存），不等TCP ACK，通常微秒级完成
         * - 到100%时，大部分数据已在TCP管道中传输，close()负担大幅减轻
         * - WiFi: flush间隔256KB（每次flush约0.5KB内部缓冲，几乎无开销）
         * - 流量: flush间隔64KB（更频繁flush，确保慢网上数据不堆积在缓冲区） */
        if (transferred >= nextFlushPoint && os) {
          try {
            plus.android.invoke(os, 'flush');
          } catch (flushErr) {
            /* flush失败不中断写入——可能连接已断，后续write()会抛异常 */
            console.warn('[OssVideoUpload] 周期性 flush 异常:', flushErr?.message || flushErr);
          }
          nextFlushPoint += FLUSH_INTERVAL;
        }

        /* 【新增】每写入后打印详细日志（调试用） */
        // console.log(`[OssVideoUpload] 写入: ${written} 字节, 累计: ${transferred}, 下次检查: ${nextLogPoint}`);
      }
      
      /* 【新增】写入完成，重置连续超时计数（该分片成功上传） */
      this._consecutiveTimeoutCount = 0;
      // 【重要】先保存写入耗时，再重置 _writeStartTime
      const savedWriteElapsed = Date.now() - this._writeStartTime;
      this._writeStartTime = 0;

      /* 【关键修复 v14】写入 100% 后 4 阶段暂停检测 + 废弃分片机制
       *
       * 目标：在写入100%→PUT响应期间，让用户能随时点击暂停。
       * 检测到暂停 → 「废弃分片」：不记录成功，disconnect连接，退出当前分片。
       * resume时此 partNumber 重新上传 → OSS multipart 允许覆盖，最坏浪费一个512KB分片。
       *
       * 4 阶段方案：
       * - Phase 1（此处）：3轮×50ms 让出 + 暂停检查（150ms 响应窗口）
       * - Phase 2（close前）：3轮×50ms 让出 + 暂停检查（150ms 响应窗口）
       * - Phase 3（close+getResponseCode）：JNI 阻塞，JS 线程冻结
       *   · 512KB: ~0.2-0.5s, 2MB(resume): ~0.2-3s
       *   · 冻结期间暂停 click 事件排队到 JS 事件队列
       * - Phase 4（getResponseCode返回后）：3轮×100ms 让出 + 暂停检查（300ms 响应窗口）
       *   · 让出期间事件循环处理排队的 click 事件 → status 变 PAUSED
       *   · 检测到暂停 → 废弃分片（disconnect + return，不 throw）
       *
       * 废弃分片 + PUT 成功重叠处理：
       * - getResponseCode 可能返回 200（PUT 成功），但用户已点击暂停
       * - 尊重用户意图 → 废弃此分片结果
       * - resume 时此 partNumber 重新上传 → OSS multipart 允许覆盖
       * - 最坏情况：浪费一个 512KB 分片重新上传（可忽略）
       *
       * 总响应窗口: Phase1(150ms)+Phase2(150ms)+Phase4(300ms)=600ms
       * Phase3 期间不可避免的短暂冻结（512KB仅0.2-0.5s） */
      for (let yi = 0; yi < 3; yi++) {
        await new Promise(r => setTimeout(r, 50));
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log('[OssVideoUpload] 写入100%后第' + (yi+1) + '轮让出检测到暂停/销毁');
          await closeAll();
          return;
        }
        if (this._networkSwitched || this._networkSwitchFatal) {
          console.log('[OssVideoUpload] 写入100%后检测到网络切换，丢弃本片重试（跳过 getResponseCode）');
          await closeAll();
          const e = new Error('Network interrupt after write');
          e.isNetworkSwitch = true;
          throw e;
        }
      }

      /* 5. 写入期间网络类型变化：同样不进死连接收尾，直接重试本分片 */
      if (this._currentNetworkType !== startNetworkType || this._networkSwitched) {
        console.warn(
          `[OssVideoUpload] 网络在写入期间切换: ${startNetworkType} → ${this._currentNetworkType}, ` +
          `丢弃当前分片并重试`,
        );
        await closeAll();
        const e = new Error(
          `Network interrupt during upload: ${startNetworkType} → ${this._currentNetworkType}`,
        );
        e.isNetworkSwitch = true;
        throw e;
      }

      /* 写入耗时日志 */
      console.log(`[OssVideoUpload] 写入耗时: ${savedWriteElapsed}ms`);

      /* 【Phase 2 让出】进入 close+getResponseCode 阻塞区前最后一次让出
       * 3轮×50ms，给用户 ~150ms 窗口点击暂停。
       * 检测到暂停 → 直接 disconnect + return，不进入阻塞区 */
      for (let yi2 = 0; yi2 < 3; yi2++) {
        await new Promise(r => setTimeout(r, 50));
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log('[OssVideoUpload] close前第' + (yi2+1) + '轮让出检测到暂停/销毁，跳过close+getResponseCode');
          try { if (conn) plus.android.invoke(conn, 'disconnect'); } catch (_) {}
          this._activeConn = null;
          await closeAll();
          return;
        }
      }

      /* 【Phase 3】close + getResponseCode（主线程 JNI 阻塞）
       *
       * Phase 1+2 已提供 300ms 响应窗口。此处进入不可避免的 JNI 阻塞区。
       *
       * 为什么放弃 worker 线程方案（v11）：
       * plus.android.implements('java.lang.Runnable', { run: ... }) 的 run()
       * 被调度回 JS 线程执行，不是真正 Java 线程，无法绕过 JNI 阻塞。
       *
       * 阻塞期间 JS 线程冻结，暂停 click 事件排队到 JS 事件队列。
       * Phase 4（下方）通过让出 JS 线程处理排队事件来检测暂停。
       *
       * 阻塞时长：
       * - close(): 取决于 TCP 缓冲区残余（写入中周期性 flush 已大幅减少）
       * - getResponseCode(): 受 readTimeout（= partUploadTimeout）保护
       * - 512KB 分片: ~0.2-0.5s | 2MB: ~0.2-3s
       *
       * 超时/无响应 → 非致命错误（可重试/重新上传）
       *
       * 【JS 线程冻结的硬性限制】：
       * Phase 3 期间暂停按钮不响应（plus.android.invoke 是 JNI 同步调用）。
       * 缓解：减小分片(512KB) + 周期性flush + readTimeout上限 + 4阶段让出窗口。 */

      let responseCode;
      const postWriteStartTime = Date.now();
      const readTimeoutSec = Math.round(javaReadTimeoutMs / 1000);
      this._inJniBlocking = true;
      try {
        console.log(
          `[OssVideoUpload] 写入100%完成，开始关闭流并等待响应（readTimeout=${readTimeoutSec}s）`,
        );

        /* 关闭写入侧（触发真实数据发送——TCP 发送缓冲区 flush + 等 ACK） */
        try { if (writableChannel) plus.android.invoke(writableChannel, 'close'); } catch (_) {}
        try { if (os) plus.android.invoke(os, 'close'); } catch (_) {}
        /* 关闭读取侧 */
        try { if (fileChannel) plus.android.invoke(fileChannel, 'close'); } catch (_) {}
        try { if (fis) plus.android.invoke(fis, 'close'); } catch (_) {}

        /* 清理引用 */
        writableChannel = null;
        fileChannel = null;
        os = null;
        fis = null;
        this._activeChannel = null;
        this._activeOs = null;
        this._activeFis = null;
        this._activeFileChannel = null;

        /* 读取 HTTP 响应码（受 readTimeout 保护） */
        try {
          responseCode = plus.android.invoke(conn, 'getResponseCode');
        } catch (responseErr) {
          const errMsg = (responseErr?.message || responseErr?.toString?.() || String(responseErr)) || '';
          const isSocketTimeout =
            errMsg.includes('timeout') ||
            errMsg.includes('timed out') ||
            errMsg.includes('SocketTimeout');

          console.warn(
            `[OssVideoUpload] getResponseCode 异常${isSocketTimeout ? `（${readTimeoutSec}s超时）` : ''}:`,
            errMsg.slice(0, 200)
          );

          if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
          this._activeConn = null;

          if (isSocketTimeout) {
            throw new Error(
              `OSS PUT response timeout (waited ${readTimeoutSec}s). Please tap "Retry Upload".`
            );
          }
          throw new Error('Java HTTP getResponseCode failed: ' + errMsg.slice(0, 200));
        }

        /* getResponseCode 已返回，解除 JNI 标记，允许 pause 安全清理 */
        this._inJniBlocking = false;

        /* 【Phase 4】阻塞结束后让出 JS 线程，处理排队的 UI 事件
         *
         * JNI 阻塞期间（Phase 3），JS 线程冻结。
         * 用户在这期间点击暂停按钮 → click 事件被排队到 JS 事件队列。
         * 只有等当前 JS 执行上下文结束 + 事件循环切换后，排队事件才处理。
         *
         * 方案：3轮×100ms 让出 + 暂停检查
         * - setTimeout(100) 让出 → JS 事件循环处理排队的 click 事件
         *   → handleTogglePause() → uploader.pause() → this.status = PAUSED
         * - 第1轮即可检测到暂停；第2-3轮为安全冗余
         *
         * 检测到暂停 → 「废弃分片」：
         * - 当前分片数据可能已在 OSS 侧成功 PUT（responseCode=200），
         *   但用户明确点击暂停，尊重用户意图
         * - 废弃处理：不记录成功，disconnect 连接，return 退出（不 throw）
         * - resume 时此分片会重新上传 → OSS multipart 允许同 partNumber 覆盖
         * - 最坏情况：一个 512KB 分片浪费重新上传（可忽略） */
        for (let yi3 = 0; yi3 < 3; yi3++) {
          await new Promise(r => setTimeout(r, 100));
          if (this.status === STATUS.PAUSED || this.destroyed) {
            console.log('[OssVideoUpload] Phase4第' + (yi3+1) + '轮让出检测到暂停/销毁，废弃当前分片（resume时重新上传覆盖）');
            if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
            this._activeConn = null;
            await closeAll();
            return;
          }
        }

        /* null/0 响应码 = 连接已死（不致命，允许重试） */
        if (responseCode == null || responseCode === 0) {
          console.warn('[OssVideoUpload] getResponseCode 返回 null/0（连接已死）');
          if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
          this._activeConn = null;
          throw new Error('OSS PUT connection dead: null/0 responseCode');
        }

        const postWriteElapsed = Date.now() - postWriteStartTime;
        console.log('[OssVideoUpload] close+getResponseCode 耗时: ' + postWriteElapsed + 'ms, responseCode=' + responseCode);

      } catch (closeOrRespErr) {
        this._inJniBlocking = false;
        /* 【Phase 4 补充】阻塞异常结束后，让出 JS 线程处理排队的 UI 事件
         * getResponseCode 超时/异常期间 JS 线程冻结，
         * 用户可能点击了暂停，事件排队。让出后检查暂停状态。
         * 如果暂停 → 废弃分片（return，不 throw），避免无谓的重试 */
        await new Promise(r => setTimeout(r, 100));
        if (this.status === STATUS.PAUSED || this.destroyed) {
          console.log('[OssVideoUpload] 阻塞异常结束后检测到暂停/销毁，废弃当前分片');
          if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
          this._activeConn = null;
          await closeAll();
          return;
        }

        console.warn('[OssVideoUpload] 关闭/读取响应失败:', closeOrRespErr?.message || closeOrRespErr);
        if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
        this._activeConn = null;
        throw new Error('OSS PUT close/response failed: ' + (closeOrRespErr?.message || closeOrRespErr));
      } finally {
        this._inJniBlocking = false;
      }

      if (responseCode >= 200 && responseCode < 300) {
        console.log(`[OssVideoUpload] Java HTTP PUT 成功: ${responseCode}, transferred=${transferred}`);
      } else if (responseCode === -1) {
        /* responseCode = -1：服务器没返回有效响应（不致命，允许重试） */
        console.warn('[OssVideoUpload] Java HTTP PUT 无有效响应: responseCode=-1');
        if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
        this._activeConn = null;
        throw new Error('OSS PUT no valid response (responseCode=-1)');
      } else {
        let errorBody = '';
        try {
          const errorStream = plus.android.invoke(conn, 'getErrorStream');
          if (errorStream) {
            const BufferedReader = plus.android.importClass('java.io.BufferedReader');
            const InputStreamReader = plus.android.importClass('java.io.InputStreamReader');
            const reader = new BufferedReader(new InputStreamReader(errorStream, 'UTF-8'));
            plus.android.importClass(reader);
            const sb = plus.android.importClass('java.lang.StringBuilder');
            const builder = new sb();
            plus.android.importClass(builder);
            let line;
            while ((line = plus.android.invoke(reader, 'readLine')) != null) {
              plus.android.invoke(builder, 'append', line);
            }
            plus.android.invoke(reader, 'close');
            errorBody = plus.android.invoke(builder, 'toString');
          }
        } catch (_) {}
        console.warn(`[OssVideoUpload] Java HTTP PUT 失败: ${responseCode}`, errorBody.slice(0, 300));
        throw new Error(`OSS PUT HTTP ${responseCode}: ${errorBody.slice(0, 200)}`);
      }

      plus.android.invoke(conn, 'disconnect');
      this._activeConn = null;
      this._activeChannel = null;

    } catch (e) {
      /* 致命错误（超时/网络切换）直接透传，不二次包装 */
      if (e?.isNetworkSwitch) {
        console.error('[OssVideoUpload] _uploadPartByJavaHttp 致命错误透传:', e?.message);
        if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
        await closeAll();
        throw e;
      }
      console.error('[OssVideoUpload] _uploadPartByJavaHttp 异常:', e?.message || e, e);
      /* 【关键】先断开连接（在closeAll之前），确保Android连接池移除此条目
       * closeAll内部也会disconnect，但这里先执行一次更安全：
       * 如果conn变量还引用着连接对象，立即断开，不让它回到连接池 */
      if (conn) { try { plus.android.invoke(conn, 'disconnect'); } catch (_) {} }
      await closeAll();
      throw new Error(`Java HTTP 上传失败: ${e.message || e}`);
    }
  }


  /**
   * PUT 二进制数据到 OSS 预签名 URL（iOS/H5 使用 uni.request）
   * 使用 uni.request 发送 PUT + ArrayBuffer（不是 multipart/form-data）
   *
   * 超时取自 _currentUploadConfig.partUploadTimeout（WiFi/弱网 80s；Android 4G/5G 90s）
   */
  _putToOss(url, data) {
    /* 根据网络类型动态调整超时时间 */
    const config = this._currentUploadConfig;
    const timeout = config.partUploadTimeout || 80 * 1000;
    
    console.log(`[OssVideoUpload] iOS/H5 PUT: 网络=${this._currentNetworkType}, 超时=${timeout/1000}s, 数据大小=${data.byteLength}字节`);
    
    return new Promise((resolve, reject) => {
      const task = uni.request({
        url,
        method: 'PUT',
        data,
        header: {},
        timeout,
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res);
          } else {
            console.warn(`[OssVideoUpload] OSS PUT HTTP ${res.statusCode}:`, typeof res.data === 'string' ? res.data.slice(0, 200) : res.data);
            reject(new Error(`OSS PUT 返回 HTTP ${res.statusCode}`));
          }
        },
        fail: (err) => {
          /* 暂停/销毁导致的 abort 不报错，静默 resolve */
          if (this.status === STATUS.PAUSED || this.destroyed) {
            resolve(null);
            return;
          }
          console.warn('[OssVideoUpload] OSS PUT 网络错误:', err?.errMsg || err);
          reject(new Error(`OSS PUT 网络错误: ${err.errMsg || 'unknown'}`));
        },
      });
      this._currentTask = task;
    });
  }

  // ==================== 工具方法 ====================

  /** 中止当前正在进行的请求任务 */
  _abortCurrentTask() {
    if (this._currentTask?.abort) {
      try { this._currentTask.abort(); } catch (e) {}
    }
    this._currentTask = null;
  }

  /** 设置状态并通知 */
  _setState(status) {
    this.status = status;
    this.onStateChange(status);
  }

  /** 发射进度事件 */
  _emitProgress() {
    const progress = this.totalSize > 0
      ? Math.min(100, Math.floor((this.currentOffset / this.totalSize) * 100))
      : 0;
    this._softProgressHighWater = Math.max(
      Number(this._softProgressHighWater || 0),
      progress,
    );
    this.onProgress({
      uploadedSize: this.currentOffset,
      totalSize: this.totalSize,
      progress: this._softProgressHighWater,
      uploadId: this.uploadId,
    });
  }

  // ==================== 网络自适应方法 ====================

  /**
   * 订阅网络状态变化（软切换）
   * @description 只更新写入/超时配置；不改已锁定的 ossPartSize；
   *              上传中 abort 当前片并由重试逻辑同 partNumber 续传
   * @private
   */
  _subscribeNetworkChange() {
    if (this._unsubscribeNetwork) return; // 已订阅

    this._unsubscribeNetwork = subscribeNetworkChange(({ oldType, newType, newConfig }) => {
      console.log(
        `[OssVideoUpload] 网络切换(软): ${oldType} → ${newType}, ` +
        `写入: writeChunk=${newConfig.writeChunkSize / 1024}KB, ` +
        `yield=${newConfig.yieldInterval / 1024}KB, ` +
        `timeout=${newConfig.partUploadTimeout / 1000}s; ` +
        `锁定 partSize 不变=${this.ossPartSize}`
      );

      this._currentNetworkType = newType;
      /* 切网只换写入配置；newConfig.ossPartSize 仅为新上传建议值，不得覆写会话锁 */
      this._currentUploadConfig = newConfig;
      this._networkSwitched = true;

      /* UPLOADING：abort 当前分片连接，让出失败由 _uploadPartWithRetry 自动重试
       * - UTS：abortOssPut disconnect，IO 线程收尾，不冻 UI
       * - plus.android：写入循环会看到 _networkSwitched / 连接失败后抛可重试错误
       * PAUSED 下切网：只更新配置，resume 用新网即可 */
      if (this.status === STATUS.UPLOADING) {
        console.warn(
          `[OssVideoUpload] 上传中网络切换(${oldType}→${newType})，中断当前分片并准备自动重试` +
          `（partSize 锁定 ${this.ossPartSize}）`,
        );
        try {
          abortNativeOssPut();
        } catch (_) {}
      }
    });
  }

  /**
   * 获取当前上传配置（供外部查询）
   * @returns {Object} 当前上传配置
   */
  getCurrentUploadConfig() {
    return this._currentUploadConfig;
  }

  /**
   * 获取当前网络类型（供外部查询）
   * @returns {string} 网络类型：wifi / 2g / 3g / 4g / 5g / unknown
   */
  getCurrentNetworkType() {
    return this._currentNetworkType;
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export default OssVideoUpload;
export { STATUS };
