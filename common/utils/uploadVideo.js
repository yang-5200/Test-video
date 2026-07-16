import { API_BASE_URL } from '@/common/config.js';
import { http, urls } from '@/common/api/index.js';
import { useUserStore } from '@/stores/user.js';
import { normalizeAppFilePath, getAppPlatform } from '@/common/utils/appFileHelper.js';
import {
  isIosNativeFileAvailable,
  readFileChunkArrayBufferIos,
  toIosNativeFilePath,
} from '@/common/utils/iosNativeFile.js';
import {
  putOssPartAsync,
  abortNativeOssPut,
  isNativeOssPutAvailable,
} from '@/common/utils/ossNativePut.js';
import OssVideoUpload from './ossVideoUpload.js';
import {
  getCurrentNetworkType,
  getCurrentNetworkTypeSync,
  getUploadConfigByNetwork,
  resolveSessionPartSize,
  subscribeNetworkChange,
} from './networkUploadConfig.js';

/** 默认分片大小 2MB（非 OSS 直传的本地分片兜底） */
const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024;

/** 单分片上传失败后自动重试次数（弱网容错） */
const MAX_CHUNK_RETRY = 3;

/** 分片重试间隔（毫秒） */
const CHUNK_RETRY_DELAY = 2000;

/** 单分片上传超时时间（毫秒）—— 超过此时间视为网络异常 */
const CHUNK_UPLOAD_TIMEOUT = 80 * 1000;

/** 连续超时阈值 —— 达到此数量触发网络波动警告 */
const CONSECUTIVE_TIMEOUT_THRESHOLD = 3;

/** 连续超时后等待重试的间隔（毫秒） */
const NETWORK_WARNING_COOLDOWN = 30 * 1000;

/** 上传状态码（与后端一致） */
export const UPLOAD_STATUS = {
  uploading: 0,
  paused: 1,
  completed: 2,
  failed: 3,
};

/** 本地缓存 key 前缀 */
const CACHE_PREFIX = 'video_upload_';

/**
 * 本地缓存管理（防崩溃恢复）
 * @description 使用 uni.setStorageSync / getStorageSync 持久化上传进度
 */
const UploadCache = {
  /** 保存上传状态到本地 */
  save(uploadId, data) {
    if (!uploadId) return;
    try {
      uni.setStorageSync(`${CACHE_PREFIX}${uploadId}`, JSON.stringify({
        ...data,
        savedAt: Date.now(),
      }));
    } catch (e) {
      console.warn('[UploadCache] save failed:', e);
    }
  },

  /** 读取本地缓存的上传状态 */
  read(uploadId) {
    if (!uploadId) return null;
    try {
      const raw = uni.getStorageSync(`${CACHE_PREFIX}${uploadId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      console.warn('[UploadCache] read failed:', e);
      return null;
    }
  },

  /** 清除指定上传任务的缓存 */
  remove(uploadId) {
    if (!uploadId) return;
    try {
      uni.removeStorageSync(`${CACHE_PREFIX}${uploadId}`);
    } catch (e) {
      // ignore
    }
  },

  /** 清除所有上传缓存（退出登录、切换账号时调用） */
  clearAll() {
    try {
      const info = uni.getStorageInfoSync();
      (info.keys || []).forEach((key) => {
        if (key.startsWith(CACHE_PREFIX)) {
          try {
            uni.removeStorageSync(key);
          } catch (e) {
            // ignore
          }
        }
      });
    } catch (e) {
      // ignore
    }
  },

  /** 清除所有上传缓存（清理过期数据） */
  clearExpired(maxAge = 24 * 60 * 60 * 1000) {
    try {
      const info = uni.getStorageInfoSync();
      const now = Date.now();
      (info.keys || []).forEach((key) => {
        if (!key.startsWith(CACHE_PREFIX)) return;
        try {
          const raw = uni.getStorageSync(key);
          if (!raw) return;
          const data = JSON.parse(raw);
          if (now - (data.savedAt || 0) > maxAge) {
            uni.removeStorageSync(key);
          }
        } catch (e) {
          // ignore
        }
      });
    } catch (e) {
      // ignore
    }
  },

  /**
   * 通过 fileMd5 查找本地缓存中的 uploadId
   * 用于 NoSuchUpload 容错：找到旧记录后调用 restart 重置
   * @param {string} fileMd5 - 文件 MD5
   * @returns {string|null} 匹配的 uploadId，未找到返回 null
   */
  findByMd5(fileMd5) {
    if (!fileMd5) return null;
    try {
      const info = uni.getStorageInfoSync();
      for (const key of (info.keys || [])) {
        if (!key.startsWith(CACHE_PREFIX)) continue;
        try {
          const raw = uni.getStorageSync(key);
          if (!raw) continue;
          const data = JSON.parse(raw);
          if (data.fileMd5 === fileMd5) {
            return String(data.uploadId || key.replace(CACHE_PREFIX, ''));
          }
        } catch (e) {
          // ignore
        }
      }
    } catch (e) {
      // ignore
    }
    return null;
  },
};

/**
 * 视频分片上传控制器
 * @description 负责初始化上传、分片续传、暂停、继续与状态同步
 *
 * 核心能力：
 * - init: 创建上传任务 + 获取 uploadId + 恢复进度
 * - chunk: 分片上传循环（2MB/片）
 * - pause: 暂停上传
 * - resume/restart: 断点续传
 * - status: 状态查询 / 页面刷新恢复
 * - 本地缓存防崩溃
 * - App 前后台切换自动恢复
 *
 * 状态机：INIT → UPLOADING → PAUSED → RESUMING → COMPLETED → FAILED
 */
export default class UploadVideo {
  constructor(options = {}) {
    /** 文件路径（必填） */
    this.filePath = options.filePath || '';
    /** 文件名 */
    this.fileName = options.fileName || '';
    /** 文件总大小（字节） */
    this.totalSize = Number(options.totalSize || 0);
    /** 视频时长（秒） */
    this.duration = Number(options.duration || 0);
    /** 视频格式（mp4/mov/avi） */
    this.format = (options.format || '').toUpperCase();
    /** 疾病分类编码 */
    this.diseaseCode = options.diseaseCode || '';
    /** 上传类型：0-本地文件，1-相机录制 */
    this.uploadType = Number(options.uploadType || 0);
    /** 是否强制新建上传任务（新选视频时为 true，暂停继续时为 false） */
    this.forceNew = Boolean(options.forceNew || false);
    /** 视频分辨率，如 "1920x1080" */
    this.resolution = options.resolution || '';
    /** 分片大小（默认 2MB） */
    this.chunkSize = Number(options.chunkSize || DEFAULT_CHUNK_SIZE);
    /** 文件 MD5（用于断点续传校验） */
    this.fileMd5 = options.fileMd5 || '';

    /* 回调函数 */
    this.onProgress = options.onProgress;
    this.onSuccess = options.onSuccess;
    this.onError = options.onError;
    this.onStateChange = options.onStateChange;
    /** 网络波动警告回调 —— 连续超时时触发，用于 UI 显示弹窗 */
    this.onNetworkWarning = options.onNetworkWarning;

    /* 超时监控相关状态 */
    /** 连续超时计数器 */
    this._consecutiveTimeoutCount = 0;
    /** 上次网络警告时间（避免频繁弹窗） */
    this._lastNetworkWarningTime = 0;
    /** 是否已触发网络警告（防止重复触发） */
    this._networkWarningTriggered = false;
    /** 超时监控 Timer ID */
    this._timeoutTimerId = null;

    this.userStore = useUserStore();

    /* 内部状态 */
    this.uploadId = options.uploadId || '';
    this.uploadedSize = Number(options.uploadedSize || 0);
    this.uploadProgress = Number(options.uploadProgress || 0);
    this.status = 'idle';
    this.destroyed = false;
    this.currentTask = null;
    this.currentOffset = Number(options.currentOffset || 0);

    /** App 前后台切换监听句柄 */
    this._appShowHandler = null;
    /** uploadLoop 并发保护：防止 App 前台恢复时重复触发上传循环 */
    this._uploadLoopRunning = false;
    /** 是否启用本地缓存（默认开启） */
    this._enableCache = options.enableCache !== false;
    /** 分片临时文件路径（用于切片后上传，上传完即删除） */
    this._chunkTempPath = '';
    /** FileSystemManager 实例（懒加载，App端用于写临时文件，小程序端用于读写） */
    this._fs = null;

    /* OSS 直传模式相关 */
    /** 是否为 OSS 直传模式（由后端 init/status 响应中的 directUpload 字段决定） */
    this.directUpload = false;
    /** 上传模式标识：'local' 或 'oss-direct' */
    this.uploadMode = 'local';
    /** OSS 分片大小（字节，由后端返回，默认 5MB） */
    this.ossPartSize = Number(options.ossPartSize || 0);
    /** OSS multipart upload ID */
    this.ossUploadId = '';
    /** 已上传的 OSS 分片列表（断点续传时由后端返回） */
    this.uploadedParts = [];
    /** H5 端文件 Blob 缓存（避免重复 fetch 整个文件） */
    this._h5Blob = null;
    /** Android OSS 分片临时文件路径（Java 切片模式，非空时走 uploadFile 而非 PUT） */
    this._ossChunkTempPath = '';

    /** pause 的 Promise（防止重复 pause，resume 需等待它完成） */
    this._pausePromise = null;
    /** 是否正在恢复上传（防止 resume 重入） */
    this._resuming = false;
    /** resume 过程中收到 pause 请求（延迟处理，不打断恢复流程） */
    this._pauseRequested = false;
    /** Android uploader 的 pause Promise（pause() 中同步触发，_doPause 中 await loop drain） */
    this._androidUploaderPausePromise = null;
    /** 是否为 resume 模式（暂停后继续，调用 resume 接口） */
    this._resumeMode = false;
    /** 是否为 restart 模式（上传失败后重试，调用 restart 接口） */
    this._restartMode = false;

    /* iOS/H5 通用 OSS 循环：切网软切换（对齐 Android OssVideoUpload） */
    /** 上传中是否发生网络切换（abort 当前片后同 part 重试） */
    this._networkSwitched = false;
    /** 当前写入/超时建议（切网可更新；不得覆盖 ossPartSize） */
    this._currentUploadConfig = getUploadConfigByNetwork(getCurrentNetworkTypeSync());
    /** 取消网络订阅 */
    this._unsubscribeNetwork = null;
    /** 进度高水位：软进度/重试时 UI 不回退 */
    this._progressHighWater = Number(options.uploadProgress || 0);
  }

  /** 获取 FileSystemManager 实例（仅小程序/App端可用，H5 返回 null） */
  get fs() {
    if (this._fs === false) return null; /* 已确认不可用 */
    if (!this._fs) {
      try {
        if (typeof uni.getFileSystemManager === 'function') {
          this._fs = uni.getFileSystemManager();
        } else {
          this._fs = false; /* 标记为不可用（H5 环境） */
        }
      } catch (e) {
        this._fs = false;
      }
    }
    return this._fs || null;
  }

  /** 判断当前是否 H5 环境（App 端有 plus 对象，不是 H5） */
  get isH5() {
    if (typeof plus !== 'undefined') return false;
    return !this.fs;
  }

  /** 判断当前是否 Android App */
  get isAndroid() {
    return getAppPlatform() === 'android';
  }

  /** 判断当前是否 iOS App */
  get isIOS() {
    return getAppPlatform() === 'ios';
  }

  // ==================== 公开 API ====================

  /**
   * 开始上传（入口方法）
   * 流程：normalizePath → setState(uploading) → initUpload() → syncUploadState() → uploadLoop()
   */
  async start() {
    this.ensureUsable();
    try {
      const platform = getAppPlatform();
      /* App 端：统一处理特殊路径 + 获取文件大小 */
      if (platform && this.filePath) {
        if (platform === 'android') {
          /* Android：处理 content:// URI、_doc/ 虚拟路径等 */
          const isSpecial = this.filePath.startsWith('content://') ||
            this.filePath.startsWith('_doc/') || this.filePath.startsWith('_www/') ||
            this.filePath.startsWith('_downloads/') || this.filePath.startsWith('_doc') ||
            this.filePath.startsWith('_www') || this.filePath.startsWith('_downloads');
          if (isSpecial) {
            console.log('[UploadVideo] 检测到特殊路径，正在转换为本地路径:', this.filePath);
            try {
              const localPath = await normalizeAppFilePath(this.filePath);
              if (localPath && localPath !== this.filePath) {
                console.log('[UploadVideo] 已转为本地路径:', localPath);
                this.filePath = localPath;
              }
            } catch (e) {
              console.warn('[UploadVideo] normalizeAppFilePath 失败，尝试继续:', e);
            }
          }
          /* Android：用 Java File.length() 获取真实文件大小 */
          try {
            const File = plus.android.importClass('java.io.File');
            const f = new File(this.filePath);
            if (f.exists()) {
              this.totalSize = Math.floor(f.length());
              console.log('[UploadVideo] Android 文件大小:', this.totalSize);
            }
          } catch (e) {
            console.warn('[UploadVideo] Android 获取文件大小失败:', e);
          }
        } else if (platform === 'ios') {
          /* iOS：处理 _doc/ 等虚拟路径（content:// 不存在于 iOS） */
          const isVirtualPath = this.filePath.startsWith('_doc/') ||
            this.filePath.startsWith('_www/') || this.filePath.startsWith('_downloads/') ||
            this.filePath.startsWith('_doc') || this.filePath.startsWith('_www') ||
            this.filePath.startsWith('_downloads');
          if (isVirtualPath) {
            console.log('[UploadVideo] iOS 检测到虚拟路径，正在解析:', this.filePath);
            try {
              const localPath = await normalizeAppFilePath(this.filePath);
              if (localPath && localPath !== this.filePath) {
                console.log('[UploadVideo] iOS 已解析路径:', localPath);
                this.filePath = localPath;
              }
            } catch (e) {
              console.warn('[UploadVideo] iOS 路径解析失败，尝试继续:', e);
            }
          }
          /* iOS：用 plus.io 获取文件大小 */
          try {
            const size = await this._getFileSizePlusIO();
            if (size > 0) {
              this.totalSize = Math.floor(size);
              console.log('[UploadVideo] iOS 文件大小:', this.totalSize);
            }
          } catch (e) {
            console.warn('[UploadVideo] iOS 获取文件大小失败，尝试 FileSystemManager:', e);
            /* 降级：用 FileSystemManager 获取 */
            try {
              if (this.fs) {
                const stat = this.fs.statSync(this.filePath);
                this.totalSize = Math.floor(stat.size || 0);
              }
            } catch (e2) {
              console.warn('[UploadVideo] FileSystemManager 获取文件大小也失败:', e2);
            }
          }
        }
      }

      this.setState('uploading');
      const result = await this.initUpload();

      /* init 返回后检查是否已被暂停（用户可能在 init 期间点击了暂停）
       * 此时 uploadId 已获取，如果用户点了暂停应该正常处理 */
      if (this.status === 'paused' || this.status === 'pausing') {
        console.log('[UploadVideo] start: init 返回后检测到暂停状态，不再继续上传');
        /* 如果 init 成功但被暂停，仍需同步 uploadId 以便后续恢复 */
        if (result.uploadId) {
          this.uploadId = result.uploadId;
          this._saveCache();
        }
        return;
      }

      await this.syncUploadState(result);

      /* syncUploadState 后再检查一次暂停状态 */
      if (this.status === 'paused' || this.status === 'pausing') {
        console.log('[UploadVideo] start: syncUploadState 后检测到暂停状态，不再继续上传');
        return;
      }

      await this.uploadLoop();
    } catch (error) {
      this.handleError(error);
      throw error;
    }
  }

  /**
   * 暂停上传（返回 Promise）
   *
   * 设计原则：
   * 1. 已有 pause 进行中 → 返回同一个 Promise
   * 2. 立即 setState('paused') + abort 当前 XHR（UI 即时反馈，分片废弃）
   * 3. 后台做进度校准 / 缓存 / 通知后端（不阻塞 UI）
   * 4. 禁止对已 abort 的任务再做危险的双重 close（闪退主因）
   */
  async pause() {
    this.ensureUsable();

    console.log(`[UploadVideo] pause: called, status=${this.status}, _resuming=${this._resuming}, _pausePromise=${!!this._pausePromise}, uploadId=${this.uploadId}`);

    /* 已有 pause 在进行中，返回同一个 Promise */
    if (this._pausePromise) {
      console.log('[UploadVideo] pause: 已有 pause 在进行中，返回同一个 Promise');
      return this._pausePromise;
    }

    /* 恢复过程中点暂停：立刻打断 */
    if (this._resuming) {
      console.log('[UploadVideo] pause: resuming 中，立即中断...');
      this._pauseRequested = true;
      this.setState('paused');

      if (this.currentTask?.abort) {
        try {
          this.currentTask.abort();
        } catch (_) {}
      }
      this.currentTask = null;

      /* 兼容旧路径：若仍有 Android Java uploader，安全触发 pause（通常已无） */
      if (this._androidUploader) {
        this._androidUploaderPausePromise = this._androidUploader.pause();
      }

      this._pausePromise = this._doPause();
      return this._pausePromise;
    }

    console.log(`[UploadVideo] pause: 执行暂停逻辑（当前状态=${this.status}）`);

    /* Step 1: 立即切换状态 */
    this.setState('paused');

    /* Step 2: abort 当前异步 PUT（废弃当前分片，resume 时同 part 重传）*/
    if (this.currentTask?.abort) {
      try {
        this.currentTask.abort();
      } catch (_) {}
    }
    this.currentTask = null;
    /* iOS / Android UTS 原生 PUT */
    try {
      abortNativeOssPut();
    } catch (_) {}

    /* 兼容旧路径 */
    if (this._androidUploader) {
      this._androidUploaderPausePromise = this._androidUploader.pause();
    }

    this._pausePromise = this._doPause();
    return this._pausePromise;
  }

  /**
   * 暂停的异步清理逻辑（私有）
   * 在 pause() 中已完成：setState('paused') + abort 当前分片 + 触发 Android uploader 暂停
   * 此方法负责：等待 Android loop drain → 发送进度 → 保存缓存 → 通知后端
   * @private
   */
  async _doPause() {
    try {
      console.log('[UploadVideo] _doPause: 等待底层任务清理...');

      /* Step 1: 等待 Android OSS 上传器循环退出（pause 已在 pause() 中同步触发）*/
      if (this._androidUploaderPausePromise) {
        try {
          await this._androidUploaderPausePromise;
        } catch (e) {
          console.warn('[UploadVideo] Android uploader pause failed:', e);
        }
        this._androidUploaderPausePromise = null;
      }

      /* Step 2: 发送当前进度 */
      this.uploadProgress = this.calculateProgress(this.uploadedSize);
      this.emitProgress({
        uploadedSize: this.uploadedSize,
        totalSize: this.totalSize,
        progress: this.uploadProgress,
        uploadId: this.uploadId,
      });

      /* Step 3: 保存进度到本地缓存 */
      this._saveCache();

      /* Step 4: 通知后端 pause 接口（校准 offset）*/
      await this._notifyBackendPause().catch((err) => {
        console.warn('[UploadVideo] pause API failed:', err);
      });
    } finally {
      this._pausePromise = null;
      /* 清除暂停请求标志，允许后续 resume 正常执行 */
      this._pauseRequested = false;
      console.log('[UploadVideo] _doPause: 完成，已清除 _pauseRequested 标志');
    }
  }

  /**
   * 异步通知后端暂停，并校准 offset
   * @private
   */
  async _notifyBackendPause() {
    if (!this.uploadId) return;

    try {
      const pauseRes = await http.post(this.buildActionUrl(urls.videoUpload.pause), {}, {
        custom: { catch: true },
      });
      const pauseResult = pauseRes?.result || pauseRes || {};

      /* 用后端 pause 返回的 uploadedSize 校准 offset；取本地和服务端的较大值，
       * 避免 pause API 和当前分片完成之间的竞态导致 offset 倒退 */
      if (pauseResult && pauseResult.uploadedSize != null) {
        const serverOffset = Number(pauseResult.uploadedSize);
        const oldOffset = this.uploadedSize;
        this.uploadedSize = Math.max(this.uploadedSize, serverOffset);
        this.currentOffset = this.uploadedSize;

        /* 如果后端返回的进度更大，更新进度显示 */
        if (this.uploadedSize > oldOffset) {
          this.uploadProgress = this.calculateProgress(this.uploadedSize);
          this.emitProgress({
            uploadedSize: this.uploadedSize,
            totalSize: this.totalSize,
            progress: this.uploadProgress,
            uploadId: this.uploadId,
            uploadStatus: pauseResult?.uploadStatus,
          });
        }
      }

      /* 更新缓存（用校准后的 offset） */
      this._saveCache();

      console.log('[UploadVideo] pause API 成功, uploadedSize=', this.uploadedSize);
    } catch (error) {
      console.warn('[UploadVideo] pause API 失败，本地暂停已生效:', error);
    }
  }

  /**
   * 恢复上传（暂停后继续，调用 resume 接口）
   *
   * 必须等 pause() 整体完成后才能继续：
   * 1. 如果有 _pausePromise，先 await
   * 2. 如果已经在 resuming / uploading，直接 return
   * 3. 设置 _resumeMode 标记，让 initUpload 调用 resume 接口
   * 4. 进入 resuming 状态后再调 initUpload() + syncUploadState()
   * 5. 如果恢复过程中用户又点了暂停，检查 _pauseRequested，直接回到 paused
   */
  async resume() {
    this.ensureUsable();
    if (!this.fileMd5) {
      const err = new Error('Cannot resume: missing fileMd5. Please re-select the video to upload.');
      console.error('[UploadVideo]', err.message);
      throw err;
    }
    if (!this.uploadId) {
      const err = new Error('Cannot resume: missing uploadId. Please re-select the video to upload.');
      console.error('[UploadVideo]', err.message);
      throw err;
    }

    /* 如果有正在进行的 pause，先等它完成 */
    if (this._pausePromise) {
      console.log('[UploadVideo] resume: 等待 pause 完成...');
      await this._pausePromise;
      /* pause 完成后 _pauseRequested 已被清除，可以继续 resume */
    }

    /* 防止重复 resume */
    if (this._resuming || this.status === 'uploading') {
      console.log('[UploadVideo] resume: 已在恢复中或正在上传，跳过');
      return;
    }

    /* 注意：不再检查 _pauseRequested，因为 _doPause 完成后会清除它 */

    this._resuming = true;
    /* 设置 resume 模式标记，让 initUpload 调用 resume 接口而非 init */
    this._resumeMode = true;
    try {
      /* 设为 resuming 状态（区别于 uploading，避免组件误判 paused） */
      this.setState('resuming');

      /* 调用 resume 接口（由 initUpload 根据 _resumeMode 标记自动选择） */
      const result = await this.initUpload();
      console.log(`[UploadVideo] resume: resume API returned uploadedSize=${result.uploadedSize}, uploadProgress=${result.uploadProgress}, canResume=${result.canResume}`);

      /* 恢复过程中用户点击了暂停：pause() 已设置 status=paused，直接返回 */
      if (this._pauseRequested || this.status === 'paused') {
        this._pauseRequested = false;
        console.log('[UploadVideo] resume: init 后检测到暂停请求，退出恢复流程');
        return;
      }

      /* 如果后端告知不可恢复（如已过期），交给 UI 显示 Upload failed，不弹技术提示 */
      if (result.canResume === false) {
        this.setState('error');
        if (this.onError) {
          this.onError({ msg: 'Upload session expired', canResume: false });
        }
        return;
      }

      /* 同步后端返回的状态（更新 uploadId、uploadedSize、currentOffset 等）
       * 如果后端显示已完成，syncUploadState 会自动调用 finishUpload */
      await this.syncUploadState(result);

      /* syncUploadState 后再检查一次暂停状态 */
      if (this._pauseRequested || this.status === 'paused') {
        this._pauseRequested = false;
        console.log('[UploadVideo] resume: syncUploadState 后检测到暂停请求，退出恢复流程');
        return;
      }

      /* 如果未完成，切换到 uploading 状态继续上传 */
      if (this.status !== 'completed' && !this.destroyed) {
        this.setState('uploading');
        /* 【关键】不在 uploadLoop 前清除 _resuming 标志
         * _resuming 在 finally 块中清除，确保 pause→resume 之间不会出现竞态
         */
        if (this.currentOffset < this.totalSize) {
          await this.uploadLoop();
        }
      }
    } catch (error) {
      /* 如果是暂停导致的错误，不抛出 */
      if (this.status === 'paused') {
        console.log('[UploadVideo] resume: 暂停导致的错误，不抛出');
        return;
      }
      this.handleError(error);
      throw error;
    } finally {
      this._resuming = false;
      this._resumeMode = false; /* 清除 resume 模式标记 */
    }
  }

  /**
   * 重新开始上传（上传失败后重试，调用 restart 接口）
   *
   * 流程：
   * 1. 检查 uploadId 是否存在
   * 2. 设置 _restartMode 标记，让 initUpload 调用 restart 接口
   * 3. 调用 initUpload() 获取新的上传状态
   * 4. 同步状态后继续上传循环
   *
   * @returns {Promise<void>}
   */
  async restart() {
    this.ensureUsable();
    if (!this.uploadId) {
      const err = new Error('Cannot restart: missing uploadId. Please re-select the video to upload.');
      console.error('[UploadVideo]', err.message);
      throw err;
    }

    /* 如果有正在进行的 pause，先等它完成 */
    if (this._pausePromise) {
      console.log('[UploadVideo] restart: 等待 pause 完成...');
      await this._pausePromise;
    }

    /* 防止重复操作 */
    if (this._resuming || this.status === 'uploading') {
      console.log('[UploadVideo] restart: 已在恢复中或正在上传，跳过');
      return;
    }

    this._resuming = true;
    /* 设置 restart 模式标记，让 initUpload 调用 restart 接口 */
    this._restartMode = true;
    try {
      /* 设为 resuming 状态 */
      this.setState('resuming');

      /* 调用 restart 接口（由 initUpload 根据 _restartMode 标记自动选择） */
      const result = await this.initUpload();
      console.log(`[UploadVideo] restart: restart API returned uploadId=${result.uploadId}, ossUploadId=${result.ossUploadId}`);

      /* 同步后端返回的状态 */
      await this.syncUploadState(result);

      /* 如果未完成，切换到 uploading 状态继续上传 */
      if (this.status !== 'completed' && !this.destroyed) {
        this.setState('uploading');
        if (this.currentOffset < this.totalSize) {
          await this.uploadLoop();
        }
      }
    } catch (error) {
      this.handleError(error);
      throw error;
    } finally {
      this._resuming = false;
      this._restartMode = false; /* 清除 restart 模式标记 */
    }
  }

  /**
   * 销毁实例（异步，等待底层连接清理完毕）
   * abort 当前任务、等 Android uploader 排空、移除 App 生命周期监听
   */
  async destroy() {
    this.destroyed = true;
    this._unsubscribeNetworkChange();
    if (this.currentTask?.abort) {
      this.currentTask.abort();
    }
    this.currentTask = null;
    /* 终止 Android 专用上传器并等待其清理完毕 */
    if (this._androidUploader) {
      try {
        await this._androidUploader.destroy();
      } catch (e) {
        console.warn('[UploadVideo] Android uploader destroy failed:', e);
      }
      this._androidUploader = null;
    }
    /* 等待可能正在进行的 pause 完成 */
    if (this._pausePromise) {
      await this._pausePromise.catch(() => {});
    }
    /* 销毁时清理临时文件 */
    this._cleanupChunkTempFile();
    /* 清理 H5 端 Blob 缓存，释放内存 */
    this._h5Blob = null;
    this._removeAppShowListener();
    this.setState('destroyed');
  }

  /**
   * 注册 App 前台恢复监听（防断网/切后台恢复）
   * @description 当 App 从后台回到前台时，自动查询后端状态并恢复上传
   */
  enableAppResumeRecovery() {
    this._removeAppShowListener();
    this._appShowHandler = () => {
      if (this.destroyed || this.status !== 'uploading') return;
      this._recoverFromAppResume();
    };
    uni.onAppShow(this._appShowHandler);
  }

  /**
   * 通过 uploadId 恢复上传（页面刷新场景）
   * @param {string} uploadId - 之前上传任务的 ID
   * @returns {boolean} 是否成功恢复
   */
  async recoverByUploadId(uploadId) {
    if (!uploadId) return false;
    this.ensureUsable();

    try {
      this.uploadId = uploadId;

      /* 先读本地缓存 */
      const cached = UploadCache.read(uploadId);
      if (cached) {
        this.currentOffset = cached.currentOffset || 0;
        this.uploadedSize = cached.uploadedSize || 0;
        this.uploadProgress = cached.uploadProgress || 0;
        this.directUpload = cached.directUpload || false;
        this.uploadMode = cached.uploadMode || 'local';
        this.ossPartSize = cached.ossPartSize || 0;
      }

      /* 再查后端最新状态 */
      this.setState('uploading');
      const statusRes = await http.get(this.buildActionUrl(urls.videoUpload.status), {}, {
        custom: { catch: true },
      });
      await this.syncUploadState(statusRes?.result || statusRes);

      /* 如果还没传完，继续传 */
      if (this.status === 'uploading' && this.currentOffset < this.totalSize) {
        await this.uploadLoop();
      }
      return true;
    } catch (error) {
      this.handleError(error);
      return false;
    }
  }

  // ==================== 内部方法 ====================

  /** 初始化上传任务（根据场景调用不同接口）
   * - 新选视频（forceNew=true）：调用 init 接口
   * - 暂停后继续（_resumeMode=true）：调用 resume 接口
   * - 上传失败后重试（_restartMode=true）：调用 restart 接口
   */
  async initUpload() {
    let apiPath;
    let requestBody;

    /* 根据场景选择接口 */
    if (this._restartMode) {
      /* 上传失败后重试：调用 restart 接口（仅需 uploadId） */
      apiPath = urls.videoUpload.restart;
      requestBody = null; /* restart 使用 Query 参数，不需要 Body */
      console.log(`[UploadVideo] restart 上传: uploadId=${this.uploadId}`);
    } else if (this._resumeMode) {
      /* 暂停后继续：调用 resume 接口 */
      apiPath = urls.videoUpload.resume;
      requestBody = {
        fileName: this.fileName,
        fileMd5: this.fileMd5,
        totalSize: this.totalSize,
        diseaseCode: this.diseaseCode,
        uploadType: this.uploadType,
        duration: this.duration,
        resolution: this.resolution,
        format: this.format,
      };
      console.log(`[UploadVideo] resume 上传: fileMd5=${this.fileMd5}`);
    } else {
      /* 新选视频：调用 init 接口 */
      apiPath = urls.videoUpload.init;
      requestBody = {
        fileName: this.fileName,
        fileMd5: this.fileMd5,
        totalSize: this.totalSize,
        diseaseCode: this.diseaseCode,
        uploadType: this.uploadType,
        duration: this.duration,
        resolution: this.resolution,
        format: this.format,
      };
      console.log(`[UploadVideo] init 上传: fileMd5=${this.fileMd5}, forceNew=${this.forceNew}`);
    }

    let response;
    if (this._restartMode) {
      /* restart 接口使用 Query 参数 */
      response = await http.post(`${apiPath}?uploadId=${this.uploadId}`, {}, {
        custom: { catch: true },
        headers: {
          'content-type': 'application/json',
        },
      });
    } else {
      response = await http.post(apiPath, requestBody, {
        custom: { catch: true },
        headers: {
          'content-type': 'application/json',
        },
      });
    }

    const result = response?.result || response || {};
    console.log(
      `[UploadVideo] init 返回: uploadId=${result.uploadId}, ` +
      `ossUploadId=${result.ossUploadId}, directUpload=${result.directUpload}, ` +
      `partSize=${result.partSize}, uploadMode=${result.uploadMode}, ` +
      `uploadedParts=${JSON.stringify(result.uploadedParts || [])}`,
    );
    return result;
  }

  /**
   * 同步后端返回的上传状态到实例属性
   * @param {Object} result - 后端返回的 result 对象
   */
  async syncUploadState(result = {}) {
    if (result.uploadId) {
      this.uploadId = result.uploadId;
    }
    if (result.fileMd5) {
      this.fileMd5 = result.fileMd5;
    }
    if (result.totalSize) {
      this.totalSize = Number(result.totalSize);
    }
    /* 使用 != null 判断，避免 uploadedSize 为 0 时被 || 当作 falsy 跳过 */
    this.uploadedSize = result.uploadedSize != null ? Number(result.uploadedSize) : (this.uploadedSize || 0);
    this.uploadProgress = result.uploadProgress != null ? Number(result.uploadProgress) : this.calculateProgress(this.uploadedSize);
    this.currentOffset = this.uploadedSize;
    /* 同步后端进度时抬高水位（续传/校准），避免条被软进度逻辑压回 */
    this._progressHighWater = Math.max(
      Number(this._progressHighWater || 0),
      Number(this.uploadProgress || 0),
    );

    /* OSS 直传模式字段：后端返回 directUpload=true 时切换到 OSS 直传流程 */
    if (result.directUpload != null) {
      this.directUpload = Boolean(result.directUpload);
    }
    if (result.uploadMode) {
      this.uploadMode = result.uploadMode;
    }
    /* 分片大小策略（会话锁定）：
     * - 断点续传：跟 uploadedParts[0].size（OSS multipart 铁律）
     * - 已有锁定值：禁止用当前网络覆盖
     * - 新上传：按开传时网络取建议值并锁定（Android WiFi 4MB / iOS WiFi 2MB / 流量 512KB） */
    const prevLocked = this.ossPartSize;
    const networkType = (await getCurrentNetworkType()) || getCurrentNetworkTypeSync();
    this.ossPartSize = resolveSessionPartSize({
      lockedPartSize: this.ossPartSize,
      uploadedParts: result.uploadedParts,
      networkType,
    });
    if (result.uploadedParts && result.uploadedParts.length > 0 && this.ossPartSize === Number(result.uploadedParts[0]?.size)) {
      console.log(`[UploadVideo] 断点续传：锁定已有分片大小 ${this.ossPartSize} 字节`);
    } else if (prevLocked > 0 && prevLocked === this.ossPartSize) {
      console.log(`[UploadVideo] 保持会话锁定分片大小 ${this.ossPartSize} 字节`);
    } else {
      console.log(`[UploadVideo] 新上传锁定分片大小 ${this.ossPartSize} 字节 (network=${networkType})`);
    }
    if (result.ossUploadId) {
      this.ossUploadId = result.ossUploadId;
    }
    if (result.uploadedParts) {
      this.uploadedParts = result.uploadedParts;
    }

    /* 触发进度回调 */
    this.emitProgress({
      uploadedSize: this.uploadedSize,
      totalSize: this.totalSize,
      progress: this.uploadProgress,
      uploadId: this.uploadId,
      finished: Boolean(result.finished),
      uploadStatus: result.uploadStatus,
      failReason: result.failReason || '',
      checkResult: result.checkResult,
    });

    /* 保存缓存（每次状态更新都持久化） */
    this._saveCache();

    /* 后端返回 checkResult=2 表示视频被拒绝（如 MD5 不匹配），视为失败 */
    if (Number(result.checkResult) === 2 || Number(result.uploadStatus) === UPLOAD_STATUS.failed) {
      this._handleBackendFailure(result);
      return;
    }

    /* 判断是否已完成 */
    if (result.finished || Number(result.uploadStatus) === UPLOAD_STATUS.completed || this.uploadedSize >= this.totalSize) {
      this.finishUpload(result);
    }
  }

  /**
   * 分片上传主循环
   * while 循环：每次取 chunkSize 大小的分片 → uploadChunk → syncUploadState（用后端返回的 uploadedSize 推进 offset）
   * 遇到 pause/destroy/finished 则退出
   *
   * offset 以服务端返回的 uploadedSize 为唯一权威来源，确保前后端一致。
   * abort 会导致 uploadChunk 返回 null，此时不更新 offset，直接退出循环。
   */
  async uploadLoop() {
    /* 【关键检查】开始上传前检查是否已被暂停（用户在 resume 期间点击暂停） */
    if (this.status === 'paused' || this.destroyed) {
      console.log('[UploadVideo] uploadLoop: 已暂停或已销毁，跳过上传');
      return;
    }

    /* 并发保护：防止 App 前台恢复时重复触发上传循环
     * 两个 uploadLoop 同时运行会导致分片重复上传、OSS size mismatch */
    if (this._uploadLoopRunning) {
      console.log('[UploadVideo] uploadLoop already running, skipping duplicate call');
      return;
    }
    this._uploadLoopRunning = true;
    try {
      /* OSS 直传模式：走独立的分片上传循环（partUrl → PUT OSS → complete） */
      if (this.directUpload) {
        return await this._ossUploadLoop();
      }

      while (!this.destroyed && this.status === 'uploading' && this.currentOffset < this.totalSize) {
      const nextOffset = this.currentOffset;
      const nextSize = Math.min(this.chunkSize, this.totalSize - nextOffset);

      /* 弱网容错：单分片上传失败自动重试，避免偶发网络抖动导致整次上传中断
       * 同时添加超时监控，防止网络波动导致任务堆积 */
      let response = null;
      let chunkError = null;
      for (let attempt = 0; attempt <= MAX_CHUNK_RETRY; attempt++) {
        if (this.destroyed || this.status !== 'uploading') break;
        try {
          /* 使用超时包装，超过 CHUNK_UPLOAD_TIMEOUT 视为超时 */
          response = await this._withTimeout(this.uploadChunk(nextOffset, nextSize));
          chunkError = null;
          break;
        } catch (err) {
          chunkError = err;
          /* abort、暂停、紧急终止导致的异常不重试 */
          if (this.destroyed || this.status === 'paused' || this.status === 'terminated') {
            break;
          }
          /* 网络警告已触发，停止继续上传，等待用户处理 */
          if (this._networkWarningTriggered) {
            console.warn('[UploadVideo] 网络警告已触发，停止上传循环');
            break;
          }
          if (attempt < MAX_CHUNK_RETRY) {
            console.warn(`[UploadVideo] chunk at offset=${nextOffset} failed (attempt ${attempt + 1}/${MAX_CHUNK_RETRY + 1}), retrying in ${CHUNK_RETRY_DELAY}ms...`, err?.message || err);
            await this._sleep(CHUNK_RETRY_DELAY);
          }
        }
      }

      /* 重试耗尽仍有错误，抛出让上层处理 */
      if (chunkError) {
        throw chunkError;
      }

      /* abort 或暂停导致 uploadChunk 返回 null 时，不更新 offset，直接退出循环 */
        if (!response) {
          console.log('[UploadVideo] uploadLoop: chunk aborted or paused, exiting at offset=', nextOffset);
          return;
        }

        const result = response?.result || response || {};
        /* 用后端返回的 uploadedSize 同步 offset，确保与服务端一致 */
        await this.syncUploadState(result);
        if (this.status !== 'uploading' || result.finished) {
          return;
        }
      }

      if (!this.destroyed && this.status === 'uploading' && this.currentOffset >= this.totalSize) {
        /* 分片全部上传完成，直接调用完成接口（无需延迟等待） */
        console.log('[UploadVideo] 所有分片上传完成，调用完成接口...');
        this.finishUpload();
      }
    } finally {
      this._uploadLoopRunning = false;
    }
  }

  // ==================== OSS 直传模式方法 ====================

  /**
   * OSS 直传分片上传主循环
   * - Android：OssVideoUpload（Java FileChannel→HTTP，数据不经 JS）
   * - iOS/H5：_ossUploadLoopGeneral（ArrayBuffer + XHR）
   */
  async _ossUploadLoop() {
    if (this.isAndroid) {
      return this._ossUploadLoopAndroid();
    }
    return this._ossUploadLoopGeneral();
  }

  /**
   * Android OSS：Java 流式 PUT（唯一可靠路径）
   * Base64/FSM 读进 JS 再 XHR 在真机上过慢或读 0 字节，不可用。
   */
  async _ossUploadLoopAndroid() {
    if (this.status === 'paused' || this.destroyed) {
      console.log('[UploadVideo] _ossUploadLoopAndroid: 已暂停或已销毁，跳过上传');
      return;
    }

    console.log(
      `[UploadVideo] _ossUploadLoopAndroid: uploadId=${this.uploadId}, ossUploadId=${this.ossUploadId}, ` +
      `directUpload=${this.directUpload}, ossPartSize=${this.ossPartSize}, ` +
      `uploadedParts count=${(this.uploadedParts || []).length}`,
    );

    let uploadCompleted = false;

    const uploader = new OssVideoUpload({
      filePath: this.filePath,
      fileName: this.fileName || '',
      fileMd5: this.fileMd5 || '',
      totalSize: this.totalSize,
      diseaseCode: this.diseaseCode || '',
      uploadType: Number(this.uploadType) || 0,
      duration: Number(this.duration) || 0,
      format: this.format || 'MP4',
      onProgress: (info) => {
        /* uploadedSize 可软刷新；百分比由 emitProgress 高水位保证不回退 */
        const softSize = Number(info.uploadedSize || 0);
        if (softSize >= this.currentOffset) {
          this.currentOffset = softSize;
          this.uploadedSize = softSize;
        }
        this.emitProgress(info);
      },
      onSuccess: () => {
        uploadCompleted = true;
      },
      onError: (err) => {
        throw err;
      },
    });

    uploader.uploadId = this.uploadId;
    uploader.ossUploadId = this.ossUploadId || '';
    /* 委托前再次确认会话锁定值（防 init 后未写入 ossPartSize） */
    this.ossPartSize = resolveSessionPartSize({
      lockedPartSize: this.ossPartSize,
      uploadedParts: this.uploadedParts,
      networkType: getCurrentNetworkTypeSync(),
    });
    uploader.ossPartSize = this.ossPartSize;
    uploader.uploadedParts = this.uploadedParts || [];
    uploader.currentOffset = this.currentOffset || 0;

    this._androidUploader = uploader;

    try {
      await uploader.startUploadOnly();

      if (uploadCompleted) {
        console.log('[UploadVideo] Android OSS 上传+complete 成功，触发 finishUpload');
        this.finishUpload();
        return;
      }

      if (this.status === 'paused' || this.status === 'pausing' || this.destroyed) {
        console.log('[UploadVideo] Android OSS 上传已暂停（未完成 complete），不调用 finishUpload');
        return;
      }
    } catch (error) {
      if (this.status === 'paused' || this.status === 'pausing') {
        console.log('[UploadVideo] Android OSS 上传已暂停');
        return;
      }
      console.error('[UploadVideo] Android OSS 上传失败:', error);
      throw error;
    } finally {
      if (this._androidUploader) {
        try {
          await this._androidUploader.destroy();
        } catch (e) {
          console.warn('[UploadVideo] Android uploader destroy failed:', e);
        }
      }
      this._androidUploader = null;
    }
  }

  /**
   * 通用 OSS 分片上传主循环（iOS / H5）
   * 流程：循环每个 part → getPartUrl → 读取分片 → PUT 到 OSS → 完成后调用 complete
   * 切网：订阅网络变化 → abort 当前片 → 同 partNumber 重试；ossPartSize 会话锁定不变
   */
  async _ossUploadLoopGeneral() {
    this.ossPartSize = resolveSessionPartSize({
      lockedPartSize: this.ossPartSize,
      uploadedParts: this.uploadedParts,
      networkType: getCurrentNetworkTypeSync(),
    });
    const partSize = this.ossPartSize;
    const totalParts = Math.ceil(this.totalSize / partSize);
    console.log(
      `[UploadVideo] _ossUploadLoopGeneral: platform=${getAppPlatform()}, ` +
      `uploadId=${this.uploadId}, partSize=${partSize} (locked), totalParts=${totalParts}, ` +
      `uploadedParts=${(this.uploadedParts || []).length}`,
    );
    const uploadedPartNumbers = new Set(
      (this.uploadedParts || []).map((p) => p.partNumber),
    );

    this._subscribeNetworkChangeForGeneral();

    try {
      /* 根据当前 offset 计算起始分片号 */
      let partNumber = Math.floor(this.currentOffset / partSize) + 1;

      while (
        !this.destroyed &&
        this.status === 'uploading' &&
        partNumber <= totalParts
      ) {
        /* 跳过已上传的分片（断点续传） */
        if (uploadedPartNumbers.has(partNumber)) {
          const partStart = (partNumber - 1) * partSize;
          const partEnd = Math.min(partStart + partSize, this.totalSize);
          this.currentOffset = partEnd;
          this.uploadedSize = partEnd;
          this.uploadProgress = this.calculateProgress(this.uploadedSize);
          this.emitProgress({
            uploadedSize: this.uploadedSize,
            totalSize: this.totalSize,
            progress: this.uploadProgress,
            uploadId: this.uploadId,
          });
          partNumber++;
          continue;
        }

        const offset = (partNumber - 1) * partSize;
        const size = Math.min(partSize, this.totalSize - offset);

        /* 弱网 / 切网：单分片失败自动重试（切网 abort 同 part 覆盖重传） */
        let response = null;
        let chunkError = null;
        for (let attempt = 0; attempt <= MAX_CHUNK_RETRY; attempt++) {
          if (this.destroyed || this.status !== 'uploading') break;
          /* 注意：勿在 await 前无条件清 _networkSwitched；
           * 切网 abort 会把 flag 置 true，若在「返回 null」时误清，会退出整场上传 */
          this._networkSwitched = false;
          try {
            const timeoutMs =
              this._currentUploadConfig?.partUploadTimeout || CHUNK_UPLOAD_TIMEOUT;
            response = await this._withTimeout(
              this._uploadChunkOss(partNumber, offset, size),
              timeoutMs,
            );
            chunkError = null;
            /* 仅成功时清 flag；null=abort，保留 flag 给外层判断切网重试 */
            if (response) {
              this._networkSwitched = false;
              break;
            }
            break;
          } catch (err) {
            chunkError = err;
            if (
              this.destroyed ||
              this.status === 'paused' ||
              this.status === 'terminated'
            ) {
              break;
            }
            if (this._networkWarningTriggered) {
              console.warn('[UploadVideo] OSS 网络警告已触发，停止上传循环');
              break;
            }
            const isNetworkInterrupt =
              err?.isNetworkSwitch === true ||
              this._networkSwitched === true ||
              err?.message?.includes('Network interrupt') ||
              err?.message?.includes('Network switch') ||
              /fail network|network error|ERR_NETWORK/i.test(String(err?.message || ''));
            if (attempt < MAX_CHUNK_RETRY) {
              const delay = isNetworkInterrupt
                ? Math.max(CHUNK_RETRY_DELAY, 2000)
                : CHUNK_RETRY_DELAY;
              console.warn(
                `[UploadVideo] OSS chunk part=${partNumber} failed ` +
                  `(attempt ${attempt + 1}/${MAX_CHUNK_RETRY + 1}` +
                  `${isNetworkInterrupt ? ', network interrupt → retry' : ''}), ` +
                  `retrying in ${delay}ms...`,
                err?.message || err,
              );
              await this._sleep(delay);
              continue;
            }
          }
        }

        if (chunkError) {
          if (
            this.status === 'paused' ||
            this.status === 'pausing' ||
            this.destroyed ||
            this.status === 'terminated'
          ) {
            console.log(
              '[UploadVideo] OSS chunk error ignored (paused/destroyed):',
              chunkError?.message || chunkError,
            );
            return;
          }
          throw chunkError;
        }

        /* 暂停 abort → null 且 status 已是 paused：退出；
         * 切网 abort → null 且仍 uploading：同片重试（pause 会先 setState paused） */
        if (!response) {
          if (
            this.status === 'uploading' &&
            !this.destroyed &&
            !this._pauseRequested
          ) {
            const delay = this._networkSwitched ? 800 : 300;
            console.warn(
              `[UploadVideo] _ossUploadLoop: part=${partNumber} abort 返回 null` +
                `${this._networkSwitched ? '（切网）' : ''}，同片重试 after ${delay}ms`,
            );
            this._networkSwitched = false;
            await this._sleep(delay);
            continue;
          }
          console.log(
            '[UploadVideo] _ossUploadLoop: chunk aborted or paused, exiting at part=',
            partNumber,
          );
          return;
        }

        /* 更新已确认进度（分片 PUT 成功） */
        this.currentOffset = offset + size;
        this.uploadedSize = this.currentOffset;
        this.uploadProgress = this.calculateProgress(this.uploadedSize);
        this.emitProgress({
          uploadedSize: this.uploadedSize,
          totalSize: this.totalSize,
          progress: this.uploadProgress,
          uploadId: this.uploadId,
        });
        this._cleanupChunkTempFile();
        this._ossChunkTempPath = '';
        this._saveCache();
        partNumber++;
      }

      if (
        !this.destroyed &&
        this.status === 'uploading' &&
        this.currentOffset >= this.totalSize
      ) {
        console.log('[UploadVideo] OSS 所有分片上传完成，调用 complete 接口...');
        try {
          const completeResult = await this._completeOssUploadWithRetry();
          await this.syncUploadState(completeResult);
        } catch (error) {
          console.error('[UploadVideo] _ossUploadLoop complete failed:', error);
          this.handleError(error);
        }
      }
    } finally {
      this._unsubscribeNetworkChange();
    }
  }

  /**
   * iOS/H5：订阅切网软切换（只换写入配置，不改锁定 partSize；上传中 abort 当前片）
   * @private
   */
  _subscribeNetworkChangeForGeneral() {
    if (this._unsubscribeNetwork) return;

    this._unsubscribeNetwork = subscribeNetworkChange(({ oldType, newType, newConfig }) => {
      console.log(
        `[UploadVideo] 网络切换(软/general): ${oldType} → ${newType}; ` +
          `timeout=${(newConfig?.partUploadTimeout || CHUNK_UPLOAD_TIMEOUT) / 1000}s; ` +
          `锁定 partSize 不变=${this.ossPartSize}`,
      );
      this._currentUploadConfig = newConfig || this._currentUploadConfig;
      this._networkSwitched = true;

      /* UPLOADING：abort 当前 XHR，由分片重试逻辑同 partNumber 续传 */
      if (this.status === 'uploading' && this.currentTask?.abort) {
        console.warn(
          `[UploadVideo] 上传中网络切换(${oldType}→${newType})，中断当前分片并准备自动重试` +
            `（partSize 锁定 ${this.ossPartSize}）`,
        );
        try {
          this.currentTask.abort();
        } catch (_) {}
      }
    });
  }

  /**
   * 取消切网订阅
   * @private
   */
  _unsubscribeNetworkChange() {
    if (typeof this._unsubscribeNetwork === 'function') {
      try {
        this._unsubscribeNetwork();
      } catch (_) {}
    }
    this._unsubscribeNetwork = null;
  }

  /**
   * 上传单个 OSS 分片：获取签名 URL → 读取分片数据 → 异步 PUT 到 OSS
   * @param {number} partNumber - OSS 分片序号（从 1 开始）
   * @param {number} offset - 当前分片在文件中的起始偏移量（字节）
   * @param {number} size - 当前分片大小（字节）
   * @returns {Promise<Object>} 上传结果
   */
  async _uploadChunkOss(partNumber, offset, size) {
    /* 1. 向后端申请 OSS 预签名 URL */
    const partUrlData = await this._getPartUrl(partNumber);
    const signedUrl = partUrlData.uploadUrl;
    if (!signedUrl) {
      throw new Error('Failed to get OSS part upload URL');
    }

    /* iOS：必须走 UTS 原生 PUT。plus.net.XHR + ArrayBuffer 会发空 body，
     * OSS 仍可能 200，导致 complete 报 actual=0。 */
    if (this.isIOS && isNativeOssPutAvailable()) {
      const filePath = toIosNativeFilePath(this.filePath) || this.filePath;
      const config = this._currentUploadConfig || {};
      console.log('[iOS-Verify-PUT] UTS native putOssPart:', {
        partNumber,
        offset,
        size,
        filePath,
        readTimeout: config.partUploadTimeout || 80 * 1000,
      });
      this.currentTask = {
        abort: () => {
          try {
            abortNativeOssPut();
          } catch (_) {}
        },
      };
      try {
        const result = await putOssPartAsync({
          filePath,
          offset,
          size,
          url: signedUrl,
          connectTimeout: 30000,
          /* 与外层 partUploadTimeout 对齐（Android UTS 生效；iOS UTS 仍为固定 40s） */
          readTimeout: config.partUploadTimeout || 80 * 1000,
          writeChunkSize: config.writeChunkSize || 32768,
          progressInterval: config.logInterval || 262144,
          onProgress: (p) => {
            if (this.status !== 'uploading' || this.destroyed) return;
            const softUploaded = offset + (p?.transferred || 0);
            this.emitProgress({
              uploadedSize: softUploaded,
              totalSize: this.totalSize,
              progress: this.totalSize > 0
                ? Math.min(99, this.calculateProgress(softUploaded))
                : 0,
              uploadId: this.uploadId,
            });
          },
        });
        const code = result?.statusCode ?? 0;
        if (code >= 200 && code < 300) {
          console.log('[iOS-Verify-PUT] OK:', {
            partNumber,
            statusCode: code,
            transferred: result?.transferred,
          });
          return { success: true, statusCode: code, transferred: result?.transferred };
        }
        throw new Error(`OSS PUT HTTP ${code}`);
      } catch (err) {
        if (this.status === 'paused' || this.status === 'pausing') {
          return null;
        }
        /* 切网 abort：勿当暂停退出；交给分片重试同 part 续传 */
        if (err?.aborted && this._networkSwitched && this.status === 'uploading') {
          const soft = new Error('Network interrupt during OSS PUT');
          soft.isNetworkSwitch = true;
          soft.aborted = true;
          throw soft;
        }
        if (err?.aborted) {
          return null;
        }
        /* busy：上一笔 PUT 未放行；abort 后再抛给上层重试 */
        if (err?.busy || String(err?.message || '').includes('busy')) {
          try {
            abortNativeOssPut();
          } catch (_) {}
        }
        /* 切网过程中的 network 错误也标成可软重试 */
        if (this._networkSwitched && this.status === 'uploading') {
          const soft = new Error(err?.message || 'Network interrupt during OSS PUT');
          soft.isNetworkSwitch = true;
          throw soft;
        }
        console.warn('[iOS-Verify-PUT] FAIL:', err?.message || err);
        throw err;
      } finally {
        this.currentTask = null;
      }
    }

    /* 2. 读取分片数据 */
    if (this.isH5) {
      const chunkData = await this._readChunkH5Blob(offset, size);
      return this._putToOss(signedUrl, chunkData, { offset, size });
    }

    /* App：读 ArrayBuffer 后异步 PUT（Android 兜底 / 非 UTS） */
    const chunkResult = await this._readChunkArrayBuffer(offset, size);

    /* 兼容：旧路径可能返回临时文件 string */
    if (typeof chunkResult === 'string') {
      this._chunkTempPath = chunkResult;
      try {
        let arrayBuffer;
        try {
          arrayBuffer = await this._readFileToArrayBuffer(chunkResult);
        } catch (_) {
          arrayBuffer = await this._readTempFileToArrayBuffer(chunkResult);
        }
        return this._putToOss(signedUrl, arrayBuffer, { offset, size });
      } finally {
        this._cleanupChunkTempFile();
      }
    }

    return this._putToOss(signedUrl, chunkResult, { offset, size });
  }

  /**
   * 调用后端 partUrl 接口获取 OSS 预签名上传 URL
   * @param {number} partNumber - OSS 分片序号（从 1 开始）
   * @returns {Promise<Object>} 包含 uploadUrl 等信息的对象
   */
  async _getPartUrl(partNumber) {
    const response = await http.get(
      urls.videoUpload.partUrl,
      { uploadId: this.uploadId, partNumber },
      { custom: { catch: true } },
    );
    return response?.result || response || {};
  }

  /**
   * 读取文件分片为 ArrayBuffer（App / 小程序端）
   * Android：优先 Java map + Base64 桥接到 JS（避免 fis.read(JS Array) 返回 0）
   * iOS：UTS 原生分片读优先 → FSM →（不再默认挂死的 plus.io）
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} length - 读取长度（字节）
   * @returns {Promise<ArrayBuffer>} 分片二进制数据
   */
  async _readChunkArrayBuffer(offset, length) {
    /* Android：不要先用 FSM（多数机型不支持绝对路径 + position），
     * 也不要用 fis.read(大/小 JS Array)（会返回 0）。
     * 用 FileChannel.map → Java byte[] → Base64 字符串 → JS ArrayBuffer。 */
    if (this.isAndroid) {
      try {
        return await this._readChunkAndroidBase64(offset, length);
      } catch (e) {
        console.warn('[UploadVideo] Android Base64 chunk read failed:', e);
      }
      /* 兜底：plus.io 按范围读取 */
      try {
        return await this._readChunkPlusIO(offset, length);
      } catch (e2) {
        console.warn('[UploadVideo] Android plus.io chunk read failed:', e2);
      }
      throw new Error(
        `Unable to read Android file chunk: offset=${offset}, length=${length}`,
      );
    }

    /* iOS：UTS 原生分片读（真机已确认 FSM 不可用、plus.io 挂死） */
    if (this.isIOS && isIosNativeFileAvailable()) {
      try {
        const buf = await readFileChunkArrayBufferIos(this.filePath, offset, length);
        const actual = buf?.byteLength ?? -1;
        const match = actual === length || (actual > 0 && actual < length);
        console.log('[iOS-Verify-3] UTS readFile chunk:', {
          source: 'upload',
          offset,
          expectLength: length,
          actualByteLength: actual,
          match,
          filePath: this.filePath,
          tip: match ? '本片长度匹配（末片可更短）' : '长度不符',
        });
        if (actual <= 0) {
          throw new Error('UTS chunk empty');
        }
        return buf;
      } catch (e) {
        console.warn('[iOS-Verify-3/4] upload UTS FAIL → try FSM:', e);
        console.warn('[UploadVideo] iOS UTS chunk read failed:', e);
      }
    }

    /* 优先使用 FileSystemManager.readFile（iOS / 小程序） */
    if (this.fs) {
      try {
        return await this._readFileSliceFSM(offset, length);
      } catch (e) {
        console.warn('[iOS-Verify-3/4] upload FSM FAIL:', e);
        console.warn('[UploadVideo] FSM read failed for OSS chunk:', e);
      }
    }

    /* iOS 不再默认进 plus.io（已知 FileReader 挂死）；非 iOS 仍可试 */
    if (!this.isIOS) {
      try {
        return await this._readChunkPlusIO(offset, length);
      } catch (e) {
        console.warn('[UploadVideo] plus.io read failed for OSS chunk:', e);
      }
    } else {
      console.warn('[iOS-Verify-4] upload skip plus.io chunk read (known hang)');
    }

    throw new Error('Unable to read file chunk on this platform');
  }

  /**
   * Android：FileChannel.map 分片 → Java byte[] → Base64 → ArrayBuffer
   * @description
   * plus.android 桥接层对 JS Array 充当 byte[] 时 fis.read() 常返回 0；
   * Base64.encodeToString(Java byte[]) 返回字符串，可安全传到 JS，再解码为 ArrayBuffer。
   * 512KB 分片约 700KB 字符串，内存可接受。
   * @param {number} offset
   * @param {number} length
   * @returns {Promise<ArrayBuffer>}
   * @private
   */
  _readChunkAndroidBase64(offset, length) {
    return new Promise((resolve, reject) => {
      let fis = null;
      try {
        const intOffset = Math.floor(offset) | 0;
        const intLength = Math.floor(length) | 0;
        if (intLength <= 0) {
          reject(new Error(`Invalid chunk length: ${length}`));
          return;
        }

        const File = plus.android.importClass('java.io.File');
        const srcFile = new File(this.filePath);
        if (!srcFile.exists()) {
          reject(new Error(`源文件不存在: ${this.filePath}`));
          return;
        }

        const FileInputStream = plus.android.importClass('java.io.FileInputStream');
        fis = new FileInputStream(srcFile);
        plus.android.importClass(fis);
        const srcChannel = fis.getChannel();
        plus.android.importClass(srcChannel);

        const FileChannelCls = plus.android.importClass('java.nio.channels.FileChannel');
        const mapMode = FileChannelCls.MapMode.READ_ONLY;
        const mappedBuffer = srcChannel.map(mapMode, intOffset, intLength);
        plus.android.importClass(mappedBuffer);

        /* 在 Java 侧分配 byte[]，避免通过 JS Array 读写 */
        const ReflectArray = plus.android.importClass('java.lang.reflect.Array');
        const Byte = plus.android.importClass('java.lang.Byte');
        const jbytes = ReflectArray.newInstance(Byte.TYPE, intLength);
        mappedBuffer.get(jbytes);

        const Base64 = plus.android.importClass('android.util.Base64');
        /* NO_WRAP = 2，避免换行 */
        const b64 = Base64.encodeToString(jbytes, 2);

        try {
          srcChannel.close();
        } catch (_) {}
        try {
          fis.close();
        } catch (_) {}
        fis = null;

        if (!b64 || typeof b64 !== 'string') {
          reject(new Error('Base64.encodeToString 返回空'));
          return;
        }

        /* atob → Uint8Array */
        const binary = typeof atob === 'function'
          ? atob(b64)
          : (() => {
              /* 极少数运行时无 atob：用 uni.base64ToArrayBuffer */
              if (typeof uni !== 'undefined' && typeof uni.base64ToArrayBuffer === 'function') {
                return null;
              }
              throw new Error('atob unavailable');
            })();

        let buffer;
        if (binary == null && typeof uni.base64ToArrayBuffer === 'function') {
          buffer = uni.base64ToArrayBuffer(b64);
        } else {
          const len = binary.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          buffer = bytes.buffer;
        }

        if (!buffer || buffer.byteLength !== intLength) {
          reject(
            new Error(
              `Base64 解码长度不匹配: 期望${intLength}, 实际${buffer ? buffer.byteLength : 0}`,
            ),
          );
          return;
        }

        console.log(
          `[UploadVideo] Android Base64 chunk ok: offset=${intOffset}, size=${intLength}`,
        );
        resolve(buffer);
      } catch (e) {
        if (fis) {
          try {
            fis.close();
          } catch (_) {}
        }
        reject(new Error(`Android Base64 分片读取失败: ${e?.message || e}`));
      }
    });
  }

  /**
   * 读取本地临时文件为 ArrayBuffer
   * @param {string} filePath - 文件路径
   * @returns {Promise<ArrayBuffer>}
   */
  _readFileToArrayBuffer(filePath) {
    return new Promise((resolve, reject) => {
      if (!this.fs) {
        reject(new Error('FileSystemManager not available'));
        return;
      }
      this.fs.readFile({
        filePath,
        success: (res) => resolve(res.data),
        fail: (err) =>
          reject(new Error(`Read file failed: ${err.errMsg || 'unknown error'}`)),
      });
    });
  }

  /**
   * H5 端读取文件分片为 Blob（带缓存，避免重复 fetch 整个文件）
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} size - 分片大小（字节）
   * @returns {Promise<Blob>} 分片 Blob
   */
  async _readChunkH5Blob(offset, size) {
    if (!this._h5Blob) {
      const res = await fetch(this.filePath);
      this._h5Blob = await res.blob();
    }
    return this._h5Blob.slice(offset, offset + size);
  }

  /**
   * PUT 二进制数据到 OSS 预签名 URL（异步，不冻 UI）
   * - H5：webview XMLHttpRequest
   * - App（iOS / Android）：plus.net.XMLHttpRequest，不设 Content-Type
   *   （uni.request 默认补 application/json → OSS 403 SignatureDoesNotMatch）
   * - 暂停：xhr.abort() → resolve(null)
   * - 切网 abort：仍 uploading → reject(isNetworkSwitch)，同 part 重试
   *
   * @param {string} url - OSS 预签名上传 URL
   * @param {Blob|ArrayBuffer} data - 分片二进制数据
   * @param {{ offset?: number, size?: number }} [meta] - 分片偏移（软进度）
   * @returns {Promise<Object|null>} 成功返回对象，暂停 abort 返回 null
   */
  _putToOss(url, data, meta = {}) {
    const partOffset = Number(meta.offset || 0);
    return new Promise((resolve, reject) => {
      const bindXhr = (xhr) => {
        xhr.open('PUT', url);
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve({ success: true });
          } else {
            reject(
              new Error(
                `OSS PUT failed: HTTP ${xhr.status} ${xhr.responseText || ''}`,
              ),
            );
          }
        };
        xhr.onerror = () => {
          if (
            this.status === 'paused' ||
            this.status === 'pausing' ||
            this.destroyed
          ) {
            resolve(null);
            return;
          }
          if (this._networkSwitched) {
            const soft = new Error('Network interrupt during OSS PUT');
            soft.isNetworkSwitch = true;
            reject(soft);
            return;
          }
          reject(new Error('OSS PUT network error'));
        };
        xhr.onabort = () => {
          if (
            this.status === 'paused' ||
            this.status === 'pausing' ||
            this.destroyed
          ) {
            resolve(null);
            return;
          }
          /* 切网软中断：交给分片重试，勿当作暂停退出整场上传 */
          if (this._networkSwitched && this.status === 'uploading') {
            const soft = new Error('Network interrupt during OSS PUT');
            soft.isNetworkSwitch = true;
            reject(soft);
            return;
          }
          resolve(null);
        };
        /* 软进度：片内上传字节推 UI（未确认成功前；emitProgress 高水位防回退） */
        try {
          if (xhr.upload && typeof xhr.upload.onprogress !== 'undefined') {
            xhr.upload.onprogress = (evt) => {
              if (this.status !== 'uploading' || this.destroyed) return;
              const loaded = Number(evt?.loaded || 0);
              if (!(loaded > 0)) return;
              const softUploaded = partOffset + loaded;
              const softProgress = this.totalSize > 0
                ? Math.min(99, this.calculateProgress(softUploaded))
                : 0;
              this.emitProgress({
                uploadedSize: softUploaded,
                totalSize: this.totalSize,
                progress: softProgress,
                uploadId: this.uploadId,
              });
            };
          }
        } catch (_) {}
        xhr.send(data);
        this.currentTask = { abort: () => xhr.abort() };
      };

      if (this.isH5) {
        bindXhr(new XMLHttpRequest());
      } else {
        const NativeXhr =
          typeof plus !== 'undefined' && plus.net && plus.net.XMLHttpRequest
            ? plus.net.XMLHttpRequest
            : XMLHttpRequest;
        bindXhr(new NativeXhr());
      }
    });
  }

  /**
   * Android 端：按 64KB 分块从临时文件读成 ArrayBuffer（桥接层对大数组不可靠）
   * 优先应由 FSM `_readFileToArrayBuffer` 完成；本方法仅作兜底。
   *
   * @param {string} filePath - 临时文件路径（由 _readAndWriteChunkJava 生成）
   * @returns {Promise<ArrayBuffer>} 文件二进制内容
   */
  _readTempFileToArrayBuffer(filePath) {
    return new Promise((resolve, reject) => {
      let fis = null;
      try {
        const File = plus.android.importClass('java.io.File');
        const tempFile = new File(filePath);

        if (!tempFile.exists()) {
          reject(new Error(`临时文件不存在: ${filePath}`));
          return;
        }

        const fileLen = Number(tempFile.length());
        if (fileLen <= 0) {
          reject(new Error(`临时文件为空: ${filePath}`));
          return;
        }

        const FileInputStream = plus.android.importClass('java.io.FileInputStream');
        fis = new FileInputStream(tempFile);
        plus.android.importClass(fis);

        const result = new Uint8Array(fileLen);
        const CHUNK_BUF_SIZE = 65536;
        let readOffset = 0;

        while (readOffset < fileLen) {
          const remaining = fileLen - readOffset;
          const bufSize = Math.min(CHUNK_BUF_SIZE, remaining);
          const buf = new Array(bufSize);
          const readLen = fis.read(buf);
          if (readLen <= 0) break;
          for (let i = 0; i < readLen; i++) {
            result[readOffset + i] = buf[i] & 0xff;
          }
          readOffset += readLen;
        }

        fis.close();
        fis = null;

        if (readOffset !== fileLen) {
          reject(new Error(`分块读取不完整: 期望${fileLen}字节, 实际${readOffset}字节`));
          return;
        }

        resolve(result.buffer);
      } catch (e) {
        if (fis) {
          try {
            fis.close();
          } catch (_) {}
        }
        reject(new Error(`Java 读取临时文件失败: ${e.message || e}`));
      }
    });
  }

  /** complete 最大重试次数（OSS 分片同步可能有延迟） */
  static MAX_COMPLETE_RETRY = 3;

  /** complete 重试间隔（毫秒） */
  static COMPLETE_RETRY_DELAY = 2000;

  /**
   * 调用后端 complete 接口完成 OSS 直传上传（带重试）
   * 后端会从 OSS 查询已上传分片、校验总大小、调用 OSS completeMultipartUpload
   * 常见失败原因：OSS 分片大小与 totalSize 不匹配（某个分片 PUT 未真正成功）
   * @returns {Promise<Object>} 后端返回的最终上传记录信息
   */
  async _completeOssUploadWithRetry() {
    let lastError = null;
    for (let attempt = 0; attempt <= UploadVideo.MAX_COMPLETE_RETRY; attempt++) {
      try {
        console.log(`[UploadVideo] complete attempt ${attempt + 1}/${UploadVideo.MAX_COMPLETE_RETRY + 1}, uploadId=${this.uploadId}, totalSize=${this.totalSize}`);
        const result = await this._completeOssUpload();
        /* 检查后端返回是否为失败状态 */
        if (result && (Number(result.uploadStatus) === UPLOAD_STATUS.failed || Number(result.checkResult) === 2)) {
          const msg = result.failReason || '视频上传校验未通过';
          console.error(`[UploadVideo] complete 返回失败: ${msg}`, result);
          throw new Error(msg);
        }
        console.log(`[UploadVideo] complete success, uploadId=${this.uploadId}`);
        return result;
      } catch (error) {
        lastError = error;
        console.warn(`[UploadVideo] complete failed (attempt ${attempt + 1}):`, error?.message || error);
        if (attempt < UploadVideo.MAX_COMPLETE_RETRY) {
          /* 等待 OSS 同步分片信息后重试 */
          await this._sleep(UploadVideo.COMPLETE_RETRY_DELAY);
        }
      }
    }
    throw lastError || new Error('视频上传完成校验失败，请重试');
  }

  /**
   * 调用后端 complete 接口（单次请求）
   * @returns {Promise<Object>} 后端返回结果
   */
  async _completeOssUpload() {
    const response = await http.post(
      this.buildActionUrl(urls.videoUpload.complete),
      {},
      { custom: { catch: true } },
    );
    return response?.result || response || {};
  }

  /** 延时工具 */
  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 上传单个分片（真正切片实现）
   * - Android：Java FileChannel.transferTo 切片写临时文件 → uni.uploadFile
   * - iOS：plus.io FileReader 按范围读取 → 写临时文件 → uni.uploadFile
   * - 小程序端：FileSystemManager.readFile(position, length) 切片 → 写临时文件 → uploadFile → 清理
   * - H5 端：fetch+Blob.slice 切片 → FormData+xhr 上传
   *
   * @param {number} offset - 当前偏移量（字节）
   * @param {number} chunkSize - 本次分片大小（字节）
   * @returns {Promise<Object>} 后端响应
   */
  async uploadChunk(offset, chunkSize) {
    if (this.isH5) {
      /* H5 端：使用 fetch + Blob.slice 切片上传 */
      return this._uploadChunkH5(offset, chunkSize);
    }

    let tempPath;
    if (this.isAndroid) {
      /* Android：用 Java 原生 FileChannel.transferTo 零拷贝切片写临时文件 */
      tempPath = await this._readAndWriteChunkJava(offset, chunkSize);
    } else {
      /* iOS / 小程序：plus.io FileReader 或 FileSystemManager 按范围读取 → 写临时文件 */
      const chunkData = await this._readFileSliceForUpload(offset, chunkSize);
      tempPath = await this._writeChunkTempFile(chunkData, offset);
    }

    this._chunkTempPath = tempPath;
    try {
      const response = await this._uploadTempFile(tempPath, offset);
      return response;
    } finally {
      this._cleanupChunkTempFile();
    }
  }

  /**
   * iOS / 小程序端：按范围读取文件分片数据
   * - iOS：优先用 plus.io FileReader.readAsArrayBuffer(file, start, length)，降级到 FileSystemManager
   * - 小程序：直接用 FileSystemManager.readFile(position, length)
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} chunkSize - 分片大小（字节）
   * @returns {Promise<ArrayBuffer>} 分片二进制数据
   */
  async _readFileSliceForUpload(offset, chunkSize) {
    /* iOS App：优先用 plus.io FileReader 按范围读取 */
    if (this.isIOS) {
      try {
        return await this._readChunkPlusIO(offset, chunkSize);
      } catch (e) {
        console.warn('[UploadVideo] iOS plus.io 读取分片失败，降级到 FileSystemManager:', e);
      }
    }
    /* 降级或小程序端：使用 FileSystemManager.readFile(position, length) */
    return this._readFileSliceFSM(offset, chunkSize);
  }

  /**
   * App 端（仅 Android）：使用 Java 原生 FileChannel.transferTo 直接切片写临时文件
   * 完全在 Java 层完成，不通过 JS-Java 桥传递 byte[] / ByteBuffer
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} chunkSize - 分片大小（字节）
   * @returns {Promise<string>} 临时文件路径
   */
  _readAndWriteChunkJava(offset, chunkSize) {
    return new Promise((resolve, reject) => {
      let fis = null;
      let fos = null;
      try {
        const File = plus.android.importClass('java.io.File');
        const srcFile = new File(this.filePath);

        if (!srcFile.exists()) {
          reject(new Error(`源文件不存在: ${this.filePath}`));
          return;
        }

        const FileInputStream = plus.android.importClass('java.io.FileInputStream');
        fis = new FileInputStream(srcFile);
        plus.android.importClass(fis);

        const srcChannel = fis.getChannel();
        plus.android.importClass(srcChannel);

        /* 定位到分片起始位置（transferTo 的 position 参数是文件中的绝对位置） */
        /* transferTo(position, count, target)：从源文件 position 处读取 count 字节写入 target */

        /* 创建临时文件 */
        const cacheDir = plus.android.invoke(plus.android.runtimeMainActivity(), 'getExternalCacheDir');
        const tempName = `chunk_${this.uploadId || Date.now()}_${offset}.tmp`;
        const tempFile = new File(cacheDir, tempName);
        const tempPath = tempFile.getAbsolutePath();

        const FileOutputStream = plus.android.importClass('java.io.FileOutputStream');
        fos = new FileOutputStream(tempFile);
        plus.android.importClass(fos);

        const destChannel = fos.getChannel();
        plus.android.importClass(destChannel);

        /* 内存映射切片：用 FileChannel.map 代替 transferTo
         * transferTo 在部分 Android 设备上返回 0 字节（不兼容）
         * map 方式与 MD5 计算使用相同的文件读取方式，已验证可用 */
        const FileChannelCls = plus.android.importClass('java.nio.channels.FileChannel');
        const mapMode = FileChannelCls.MapMode.READ_ONLY;
        const mappedBuffer = srcChannel.map(mapMode, Math.floor(offset), Math.floor(chunkSize));
        plus.android.importClass(mappedBuffer);
        destChannel.write(mappedBuffer);

        srcChannel.close();
        destChannel.close();
        fis.close();
        fos.close();
        fis = null;
        fos = null;

        resolve(tempPath);
      } catch (e) {
        if (fis) { try { fis.close(); } catch (e2) {} }
        if (fos) { try { fos.close(); } catch (e2) {} }
        reject(new Error(`Java 原生分片读取失败: ${e.message || e}`));
      }
    });
  }

  /**
   * H5 端分片上传实现
   * 使用 fetch 读取文件 → Blob.slice 切片 → FormData + XMLHttpRequest 上传
   */
  _uploadChunkH5(offset, chunkSize) {
    return new Promise((resolve, reject) => {
      fetch(this.filePath)
        .then((res) => res.blob())
        .then((blob) => {
          /* 从 Blob 中切出指定范围 */
          const chunkBlob = blob.slice(offset, offset + chunkSize);
          const formData = new FormData();
          formData.append('file', chunkBlob, this.fileName);

          const xhr = new XMLHttpRequest();
          xhr.open('POST', this.buildChunkUrl(offset));
          xhr.setRequestHeader('token', this.userStore.token || this.userStore.userInfo?.token || '');

          xhr.onload = () => {
            try {
              const data = typeof xhr.responseText === 'string' ? JSON.parse(xhr.responseText) : xhr.responseText;
              if (data?.code === 200 || data?.code === 1 || data?.success) {
                resolve(data);
                return;
              }
              reject(data || { msg: '视频分片上传失败' });
            } catch (e) {
              reject(e);
            }
          };

          xhr.onerror = () => {
            if (this.status === 'paused' || this.status === 'pausing' || this.status === 'destroyed') {
              resolve(null);
              return;
            }
            reject(new Error('网络请求失败'));
          };

          xhr.onabort = () => {
            resolve(null); /* 暂停时 abort 静默处理 */
          };

          xhr.send(formData);
          /* 保存引用以便 abort */
          this.currentTask = { abort: () => xhr.abort() };
        })
        .catch((err) => {
          reject(new Error(`读取文件失败: ${err.message}`));
        });
    });
  }

  /**
   * App 端：使用 plus.io 按范围读取文件分片
   * 通过 FileReader.readAsArrayBuffer(file, start, length) 只读取指定范围的字节，
   * 避免将整个大文件加载到内存（适用于几百 MB 的视频文件）
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} length - 读取长度（字节）
   * @returns {Promise<ArrayBuffer>} 分片二进制数据
   */
  _readChunkPlusIO(offset, length) {
    return new Promise((resolve, reject) => {
      const normalizedPath = this._normalizePlusIOPath(this.filePath);
      plus.io.resolveLocalFileSystemURL(normalizedPath, (entry) => {
        entry.file((file) => {
          const reader = new plus.io.FileReader();
          reader.onloadend = (e) => {
            if (e.target.error) {
              reject(new Error(`plus.io FileReader 读取失败: ${e.target.error}`));
            } else {
              resolve(e.target.result);
            }
          };
          reader.onerror = (err) => {
            reject(new Error(`plus.io FileReader 错误: ${JSON.stringify(err)}`));
          };
          /* 按范围读取：readAsArrayBuffer(file, start, length) 只读取指定字节范围 */
          reader.readAsArrayBuffer(file, offset, length);
        }, (err) => {
          reject(new Error(`plus.io entry.file 失败: ${JSON.stringify(err)}`));
        });
      }, (err) => {
        reject(new Error(`plus.io resolveLocalFileSystemURL 失败: ${JSON.stringify(err)}, path=${normalizedPath}`));
      });
    });
  }

  /**
   * App 端：通过 plus.io 获取文件大小
   * @returns {Promise<number>} 文件大小（字节）
   */
  _getFileSizePlusIO() {
    return new Promise((resolve, reject) => {
      const normalizedPath = this._normalizePlusIOPath(this.filePath);
      plus.io.resolveLocalFileSystemURL(normalizedPath, (entry) => {
        entry.file((file) => {
          resolve(file.size || 0);
        }, (err) => {
          reject(new Error(`获取文件大小失败: ${JSON.stringify(err)}`));
        });
      }, (err) => {
        reject(new Error(`获取文件大小失败: ${JSON.stringify(err)}`));
      });
    });
  }

  /**
   * 小程序端：使用 FileSystemManager.readFile(position, length) 精确切片
   * @param {number} offset - 起始偏移量（字节）
   * @param {number} length - 读取长度（字节）
   * @returns {Promise<ArrayBuffer>} 分片二进制数据
   */
  _readFileSliceFSM(offset, length) {
    return new Promise((resolve, reject) => {
      this.fs.readFile({
        filePath: this.filePath,
        /* 不传 encoding 返回 ArrayBuffer，支持 position/length 精确切片 */
        position: offset,
        length: length,
        success: (res) => {
          const data = res.data;
          const byteLength =
            data && typeof data.byteLength === 'number'
              ? data.byteLength
              : data && data.length != null
                ? data.length
                : -1;
          const match = byteLength === length;
          if (!this._fsmVerifyLoggedCount) this._fsmVerifyLoggedCount = 0;
          if (this._fsmVerifyLoggedCount < 3 || !match) {
            this._fsmVerifyLoggedCount += 1;
            console.log('[iOS-Verify-3] FSM readFile chunk:', {
              source: 'uploadVideo',
              offset,
              expectLength: length,
              actualByteLength: byteLength,
              match,
              filePath: this.filePath,
              tip: match
                ? '本片长度匹配'
                : '长度不符：position/length 可能未生效或读了整文件',
            });
          }
          resolve(data);
        },
        fail: (err) => {
          console.warn('[iOS-Verify-3] FSM readFile FAIL:', {
            offset,
            length,
            errMsg: err && err.errMsg,
            filePath: this.filePath,
          });
          reject(new Error(`读取文件分片失败: ${err.errMsg || 'unknown error'}`));
        },
      });
    });
  }

  /**
   * 归一化文件路径，适配 plus.io API 要求
   * plus.io 需要绝对路径或 file:// 协议头
   * @description
   * - Android 11+ 分区存储下 cache 路径需保留原样（不加 file://）
   * - uni-app 私有目录 (_doc/_www/_downloads) 用 sdk 路径格式直接传入
   */
  _normalizePlusIOPath(filePath) {
    if (!filePath) return filePath;
    /* 已有协议头直接返回 */
    if (filePath.startsWith('file://') || filePath.startsWith('http://') || filePath.startsWith('https://')) {
      return filePath;
    }
    /* content:// URI 不加 file:// 前缀（plus.io 不支持，应在上游已转为本地路径） */
    if (filePath.startsWith('content://')) {
      return filePath;
    }
    /* Android 绝对路径补 file:// 前缀（绝对路径才走这里） */
    if (filePath.startsWith('/')) {
      return 'file://' + filePath;
    }
    /* _doc/ _www/ _downloads/ 等 uni-app 私有目录相对路径，plus.io 原生支持 */
    const privatePrefixes = ['_doc/', '_www/', '_downloads/', '_doc', '_www', '_downloads'];
    for (const prefix of privatePrefixes) {
      if (filePath.startsWith(prefix)) {
        return filePath;
      }
    }
    /* 其他未知格式：尝试作为 file:// 绝对路径兜底 */
    return 'file://' + filePath;
  }

  /**
   * 将分片 ArrayBuffer 数据写入临时文件
   * @param {ArrayBuffer} chunkData - 分片二进制数据
   * @param {number} offset - 当前偏移量（用于生成唯一临时文件名）
   * @returns {Promise<string>} 临时文件路径
   */
  _writeChunkTempFile(chunkData, offset) {
    return new Promise((resolve, reject) => {
      /* 临时文件名：video_chunk_{uploadId}_{offset}.tmp */
      const tempFileName = `video_chunk_${this.uploadId || Date.now()}_${offset}.tmp`;
      /* 兼容多端临时目录 */
      let tempDir = '';
      // #ifdef MP-WEIXIN
      tempDir = wx.env.USER_DATA_PATH;
      // #endif
      // #ifdef APP-PLUS
      /* App 端使用 _doc/ 目录（plus.io 私有目录，可读写） */
      tempDir = '_doc';
      // #endif
      if (!tempDir) {
        /* H5 或其他环境降级处理 */
        tempDir = `${this.filePath}_chunks`;
      }
      const tempPath = `${tempDir}/${tempFileName}`;

      try {
        this.fs.writeFile({
          filePath: tempPath,
          data: chunkData,
          /* ArrayBuffer 数据不需要 encoding 参数 */
          success: () => {
            resolve(tempPath);
          },
          fail: (err) => {
            console.error('[UploadVideo] writeChunkTempFile failed:', err);
            reject(new Error(`写入临时分片文件失败: ${err.errMsg || 'unknown error'}`));
          },
        });
      } catch (error) {
        reject(new Error('写入临时文件失败: 不支持的操作'));
      }
    });
  }

  /**
   * 上传临时分片文件到服务端
   * @param {string} tempFilePath - 临时分片文件路径
   * @param {number} offset - 当前偏移量（用于 URL query）
   * @returns {Promise<Object>} 后端响应数据
   */
  _uploadTempFile(tempFilePath, offset) {
    return new Promise((resolve, reject) => {
      const task = uni.uploadFile({
        url: this.buildChunkUrl(offset),
        filePath: tempFilePath,
        name: 'file',
        formData: {},
        header: {
          token: this.userStore.token || this.userStore.userInfo?.token || '',
        },
        success: (res) => {
          try {
            const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
            if (data?.code === 200 || data?.code === 1 || data?.success) {
              resolve(data);
              return;
            }
            const error = data || { msg: '视频分片上传失败' };
            reject(error);
          } catch (error) {
            reject(error);
          }
        },
        fail: (error) => {
          /* 暂停/销毁期间的失败不报错，静默 resolve（含 pausing 中间态） */
          if (this.status === 'paused' || this.status === 'pausing' || this.status === 'destroyed' || this.status === 'terminated') {
            resolve(null);
            return;
          }
          reject(error);
        },
      });

      this.currentTask = task;
    });
  }

  /** 清理分片临时文件 */
  _cleanupChunkTempFile() {
    if (!this._chunkTempPath) return;
    try {
      this.fs.unlink({
        filePath: this._chunkTempPath,
        success: () => {
          this._chunkTempPath = '';
        },
        fail: () => {
          this._chunkTempPath = '';
        },
      });
    } catch (e) {
      // ignore cleanup errors
      this._chunkTempPath = '';
    }
  }

  /** 构建操作类接口 URL（pause/restart/status 带 uploadId 参数） */
  buildActionUrl(path) {
    return `${path}?uploadId=${encodeURIComponent(this.uploadId)}`;
  }

  /**
   * 构建分片上传完整 URL
   * chunk 接口不走 axios/http 封装，直接用 uni.uploadFile
   * 需要拼接完整 URL：baseUrl + chunk 路径 + query(uploadId + offset)
   */
  buildChunkUrl(offset) {
    /* API_BASE_URL 格式如 'http://host/yunpeng-api/'，去掉尾部斜杠 */
    let baseUrl = API_BASE_URL || '';
    if (baseUrl.endsWith('/')) {
      baseUrl = baseUrl.slice(0, -1);
    }
    /* chunk 路径已含前导 '/' 如 '/api/v1/videoUpload/chunk' */
    const chunkPath = urls.videoUpload.chunk || '/api/v1/videoUpload/chunk';
    const query = `uploadId=${encodeURIComponent(this.uploadId)}&offset=${offset}`;
    return `${baseUrl}${chunkPath}?${query}`;
  }

  /** 计算上传进度百分比 0-100 */
  calculateProgress(uploadedSize) {
    if (!this.totalSize) return 0;
    return Math.min(100, Math.floor((uploadedSize / this.totalSize) * 100));
  }

  /**
   * 完成上传处理
   * 更新最终状态 → 触发 progress(finished=true) → 触发 success 回调 → 清除本地缓存
   */
  finishUpload(result = {}) {
    this.currentTask = null;
    this.currentOffset = this.totalSize;
    this.uploadedSize = this.totalSize;
    this.uploadProgress = 100;
    this.setState('completed');
    this.emitProgress({
      uploadedSize: this.uploadedSize,
      totalSize: this.totalSize,
      progress: 100,
      uploadId: this.uploadId,
      finished: true,
      uploadStatus: UPLOAD_STATUS.completed,
    });
    if (this.onSuccess) {
      this.onSuccess({
        uploadId: this.uploadId,
        fileName: this.fileName,
        filePath: result.filePath || this.filePath,
        fileMd5: this.fileMd5,
        totalSize: this.totalSize,
        duration: this.duration,
        format: this.format,
        raw: result,
      });
    }
    /* 上传完成，清除缓存 */
    this._clearCache();
    this._removeAppShowListener();
  }

  /**
   * 触发 onProgress 回调
   * 上传活跃态下进度取高水位，避免切网/分片重试时软进度回退
   */
  emitProgress(payload = {}) {
    const incoming = Number(payload.progress || 0);
    const active =
      this.status === 'uploading' ||
      this.status === 'paused' ||
      this.status === 'pausing' ||
      this.status === 'resuming';
    let progress = incoming;
    if (payload.finished) {
      progress = 100;
      this._progressHighWater = 100;
    } else if (active) {
      progress = Math.max(Number(this._progressHighWater || 0), incoming);
      this._progressHighWater = progress;
    } else {
      this._progressHighWater = progress;
    }
    this.uploadProgress = progress;
    if (this.onProgress) {
      this.onProgress({ ...payload, progress });
    }
  }

  /** 触发 onStateChange 回调 */
  setState(state) {
    this.status = state;
    if (this.onStateChange) {
      this.onStateChange(state);
    }
  }

  /** 后端返回失败状态时的处理（uploadStatus=3 或 checkResult=2） */
  _handleBackendFailure(result = {}) {
    this.currentTask = null;
    this.setState('error');
    this._clearCache();
    /* 不对客户 toast 原始 failReason / 日志，仅回调 UI 展示 Upload failed */
    const message = result.failReason || 'Upload failed';
    console.warn('[UploadVideo] backend failure:', message);
    if (this.onError) {
      this.onError({
        msg: message,
        failReason: result.failReason,
        checkResult: result.checkResult,
        canResume: result.canResume,
      });
    }
  }

  /**
   * 判断错误是否为可恢复的网络错误
   * 可恢复：网络超时、断网、请求失败
   * 不可恢复：服务端拒绝、MD5 不匹配、会话失效
   * @private
   */
  _isRecoverableError(error) {
    if (!error) return true;
    /* 后端明确返回失败状态 */
    if (error.checkResult === 2 || error.uploadStatus === 3) return false;
    if (error.canResume === false) return false;
    const msg = String(error.msg || error.message || error.errMsg || '').toLowerCase();
    /* 不可恢复的关键词 */
    if (msg.includes('md5') || msg.includes('checksum') || msg.includes('expired') ||
        msg.includes('rejected') || msg.includes('format') || msg.includes('not supported') ||
        msg.includes('session')) {
      return false;
    }
    /* 默认：网络类错误视为可恢复 */
    return true;
  }

  /** 统一错误处理 */
  handleError(error) {
    if (this.destroyed || this.status === 'paused' || this.status === 'destroyed' || this.status === 'terminated') {
      return;
    }
    this.currentTask = null;

    /* 区分可恢复错误和不可恢复错误 */
    const isRecoverable = this._isRecoverableError(error);

    this.setState('error');

    if (isRecoverable) {
      /* 网络失败：保留缓存，方便用户重试时续传 */
      console.log('[UploadVideo] 可恢复错误，保留缓存供重试');
    } else {
      /* 不可恢复失败：清除缓存 */
      this._clearCache();
    }

    /* 不对客户弹 toast（可能含 JNI/OSS 等技术信息），交给 UI 红色 Upload failed */
    const message = error?.msg || error?.message || 'Upload failed';
    console.warn('[UploadVideo] upload error:', message);
    if (this.onError) {
      this.onError({ ...error, canResume: isRecoverable });
    }
  }

  /** 前置检查：确保实例可用且文件路径存在 */
  ensureUsable() {
    if (this.destroyed) {
      throw new Error('UploadVideo instance has been destroyed');
    }
    if (!this.filePath) {
      throw new Error('filePath is required');
    }
  }

  // ==================== 私有方法（本地缓存 & App 恢复） ====================

  // ==================== 网络超时监控 & 紧急终止 ====================

  /**
   * 为分片上传任务添加超时监控
   * @param {Promise} uploadPromise - 原始上传 Promise（如 uploadChunk 或 _uploadChunkOss）
   * @param {number} timeoutMs - 超时时间（毫秒），默认 CHUNK_UPLOAD_TIMEOUT
   * @returns {Promise} 带超时监控的 Promise，超时时抛出 TimeoutError
   * @private
   */
  _withTimeout(uploadPromise, timeoutMs = CHUNK_UPLOAD_TIMEOUT) {
    return new Promise((resolve, reject) => {
      /* 清除之前的计时器 */
      if (this._timeoutTimerId) {
        clearTimeout(this._timeoutTimerId);
        this._timeoutTimerId = null;
      }

      /* 设置超时计时器 */
      this._timeoutTimerId = setTimeout(() => {
        /* 超时后终止当前上传任务 */
        if (this.currentTask?.abort) {
          this.currentTask.abort();
        }
        const timeoutError = new Error(`Upload timeout after ${timeoutMs / 1000}s`);
        timeoutError.isTimeout = true;
        reject(timeoutError);
      }, timeoutMs);

      /* 执行原始上传任务 */
      uploadPromise
        .then((result) => {
          if (this._timeoutTimerId) {
            clearTimeout(this._timeoutTimerId);
            this._timeoutTimerId = null;
          }
          /* 上传成功，重置连续超时计数 */
          this._consecutiveTimeoutCount = 0;
          resolve(result);
        })
        .catch((err) => {
          if (this._timeoutTimerId) {
            clearTimeout(this._timeoutTimerId);
            this._timeoutTimerId = null;
          }
          /* 如果是暂停导致的错误，不计入超时计数 */
          if (this.status === 'paused' || this.status === 'pausing' || this.destroyed) {
            reject(err);
            return;
          }
          /* 超时错误增加计数 */
          if (err.isTimeout) {
            this._consecutiveTimeoutCount++;
            console.warn(`[UploadVideo] 分片超时，连续超时次数: ${this._consecutiveTimeoutCount}/${CONSECUTIVE_TIMEOUT_THRESHOLD}`);
            /* 检查是否需要触发网络警告 */
            this._checkNetworkWarning();
          }
          reject(err);
        });
    });
  }

  /**
   * 检查是否需要触发网络波动警告
   * 当连续超时达到阈值时：
   * 1. 先自动终止上传进程（防止 App 崩溃）
   * 2. 再触发 onNetworkWarning 回调显示弹窗
   * @private
   */
  async _checkNetworkWarning() {
    /* 已触发过警告，不重复触发 */
    if (this._networkWarningTriggered) return;

    /* 冷却期内不重复触发 */
    const now = Date.now();
    if (now - this._lastNetworkWarningTime < NETWORK_WARNING_COOLDOWN) return;

    /* 连续超时达到阈值 */
    if (this._consecutiveTimeoutCount >= CONSECUTIVE_TIMEOUT_THRESHOLD) {
      console.warn(`[UploadVideo] 连续超时 ${this._consecutiveTimeoutCount} 次，自动终止上传进程`);
      this._networkWarningTriggered = true;
      this._lastNetworkWarningTime = now;

      /* 【关键】先自动终止上传进程，防止 App 崩溃 */
      await this._autoTerminateForNetworkIssue();

      /* 进程已终止后，再触发回调显示弹窗 */
      if (this.onNetworkWarning) {
        this.onNetworkWarning({
          consecutiveTimeoutCount: this._consecutiveTimeoutCount,
          message: 'The network is too unstable. Please try again later.',
          isAutoTerminated: true, /* 标识：已自动终止 */
          canRetry: true, /* 用户可以重新上传 */
        });
      }
    }
  }

  /**
   * 网络波动时自动终止上传进程
   * @description 连续超时达到阈值时自动调用，确保 App 不会崩溃
   * 设置为 error 状态，但保留缓存以便重试
   * @private
   */
  async _autoTerminateForNetworkIssue() {
    console.log('[UploadVideo] 自动终止上传进程（网络波动）');

    /* 清除超时计时器 */
    if (this._timeoutTimerId) {
      clearTimeout(this._timeoutTimerId);
      this._timeoutTimerId = null;
    }

    /* Abort 当前上传任务 */
    if (this.currentTask?.abort) {
      try {
        this.currentTask.abort();
      } catch (e) {
        console.warn('[UploadVideo] abort currentTask failed:', e);
      }
    }
    this.currentTask = null;

    /* 销毁 Android OSS uploader */
    if (this._androidUploader) {
      try {
        await this._androidUploader.destroy();
      } catch (e) {
        console.warn('[UploadVideo] Android uploader destroy failed:', e);
      }
      this._androidUploader = null;
    }

    /* 等待可能的 pause 完成 */
    if (this._pausePromise) {
      try {
        await this._pausePromise;
      } catch (e) {
        /* 忽略 */
      }
      this._pausePromise = null;
    }

    /* 清理临时文件 */
    this._cleanupChunkTempFile();
    this._ossChunkTempPath = '';
    this._h5Blob = null;

    /* 移除监听 */
    this._removeAppShowListener();

    /* 设置为 error 状态（但不是 destroyed，允许重新使用） */
    this._uploadLoopRunning = false;
    this.setState('error');

    /* 保留缓存，用户可以重新上传 */
    console.log('[UploadVideo] 上传进程已终止，状态设为 error，可重新上传');
  }

  /**
   * 紧急终止所有上传任务
   * @description 用于网络波动导致任务堆积时，立即杀死所有上传进程，防止程序崩溃
   * - 立即 abort 当前任务
   * - 销毁 Android OSS uploader
   * - 关闭所有 Java HTTP 连接
   * - 清理临时文件
   * - 设置为 terminated 状态
   * @returns {Promise<void>}
   */
  async emergencyStop() {
    console.log('[UploadVideo] 执行紧急终止...');

    /* 清除超时计时器 */
    if (this._timeoutTimerId) {
      clearTimeout(this._timeoutTimerId);
      this._timeoutTimerId = null;
    }

    /* 立即标记为终止状态，停止所有上传循环 */
    this.setState('terminated');
    this.destroyed = true;

    /* Abort 当前上传任务 */
    if (this.currentTask?.abort) {
      try {
        this.currentTask.abort();
      } catch (e) {
        console.warn('[UploadVideo] abort currentTask failed:', e);
      }
    }
    this.currentTask = null;

    /* 销毁 Android OSS uploader 并等待清理完成 */
    if (this._androidUploader) {
      try {
        await this._androidUploader.destroy();
      } catch (e) {
        console.warn('[UploadVideo] Android uploader destroy failed:', e);
      }
      this._androidUploader = null;
    }

    /* 等待可能的 pause 完成 */
    if (this._pausePromise) {
      try {
        await this._pausePromise;
      } catch (e) {
        /* 忽略 */
      }
      this._pausePromise = null;
    }

    /* 清理临时文件 */
    this._cleanupChunkTempFile();
    this._ossChunkTempPath = '';

    /* 清理 H5 Blob 缓存 */
    this._h5Blob = null;

    /* 移除监听 */
    this._removeAppShowListener();

    /* 重置超时计数 */
    this._consecutiveTimeoutCount = 0;
    this._networkWarningTriggered = false;

    console.log('[UploadVideo] 紧急终止完成，所有上传进程已杀死');

    /* 触发错误回调（告知用户网络问题） */
    if (this.onError) {
      this.onError({
        msg: 'Network connection is unstable. Upload has been stopped to prevent app crash.',
        isEmergencyStop: true,
        canResume: true, /* 用户可以在网络恢复后重新上传 */
      });
    }
  }

  /**
   * 重置网络警告状态
   * @description 用户在网络恢复后可以手动调用此方法，允许再次触发警告
   */
  resetNetworkWarning() {
    this._consecutiveTimeoutCount = 0;
    this._networkWarningTriggered = false;
    this._lastNetworkWarningTime = 0;
    console.log('[UploadVideo] 网络警告状态已重置');
  }

  /** 保存当前上传进度到本地 Storage */
  _saveCache() {
    if (!this._enableCache || !this.uploadId) return;
    UploadCache.save(this.uploadId, {
      uploadId: this.uploadId,
      fileName: this.fileName,
      filePath: this.filePath,
      fileMd5: this.fileMd5,
      totalSize: this.totalSize,
      duration: this.duration,
      format: this.format,
      diseaseCode: this.diseaseCode,
      uploadType: this.uploadType,
      currentOffset: this.currentOffset,
      uploadedSize: this.uploadedSize,
      uploadProgress: this.uploadProgress,
      status: this.status,
      directUpload: this.directUpload,
      uploadMode: this.uploadMode,
      ossPartSize: this.ossPartSize,
    });
  }

  /** 清除本地缓存 */
  _clearCache() {
    if (this.uploadId) {
      UploadCache.remove(this.uploadId);
    }
  }

  /** App 回到前台时的自动恢复逻辑 */
  async _recoverFromAppResume() {
    try {
      /* uploadId 为空时无法查询状态，跳过恢复（可能是 init 还未返回或已被清除） */
      if (!this.uploadId) {
        console.warn('[UploadVideo] app resume recovery skipped: no uploadId');
        return;
      }
      const statusRes = await http.get(this.buildActionUrl(urls.videoUpload.status), {}, {
        custom: { catch: true },
      });
      const result = statusRes?.result || statusRes || {};

      /* 后端显示已完成 */
      if (result.finished || Number(result.uploadStatus) === UPLOAD_STATUS.completed) {
        this.finishUpload(result);
        return;
      }

      /* 后端显示还在传，用后端的 uploadedSize 直接同步 offset（后端为唯一权威来源） */
      if (Number(result.uploadStatus) === UPLOAD_STATUS.uploading && result.uploadedSize != null) {
        this.currentOffset = Number(result.uploadedSize);
        this.uploadedSize = this.currentOffset;
        this.uploadProgress = this.calculateProgress(this.uploadedSize);
        /* 同步 OSS 直传字段（uploadedParts 等），确保恢复后能正确跳过已传分片 */
        if (result.directUpload != null) {
          this.directUpload = Boolean(result.directUpload);
        }
        /* 续传/恢复：跟已有分片或本地锁定值，禁止用当前网络覆盖 partSize */
        this.ossPartSize = resolveSessionPartSize({
          lockedPartSize: this.ossPartSize,
          uploadedParts: result.uploadedParts,
          networkType: getCurrentNetworkTypeSync(),
        });
        if (result.uploadedParts) {
          this.uploadedParts = result.uploadedParts;
        }
        this.emitProgress({
          uploadedSize: this.uploadedSize,
          totalSize: this.totalSize,
          progress: this.uploadProgress,
          uploadId: this.uploadId,
        });

        /* 如果之前是暂停状态，不自动恢复；否则继续上传
         * uploadLoop 内部有 _uploadLoopRunning 并发保护，
         * 如果上传循环已在运行，会自动跳过 */
        if (this.status === 'uploading') {
          await this.uploadLoop();
        }
      }
    } catch (error) {
      console.warn('[UploadVideo] app resume recovery failed:', error);
    }
  }

  /** 移除 App 前台监听 */
  _removeAppShowListener() {
    if (this._appShowHandler) {
      uni.offAppShow(this._appShowHandler);
      this._appShowHandler = null;
    }
  }
}

/** 导出缓存管理工具（供外部手动清理使用） */
export { UploadCache };
