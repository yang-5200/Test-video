/**
 * MD5 工具模块
 * @description 基于 js-md5 提供：
 * - 字符串 MD5（md5Encode / md5Upper / md516）
 * - 文件级增量 MD5（computeFileMd5，分片读取大文件避免内存溢出）
 *
 * App 端策略：
 * - Android：Java 原生 MessageDigest，失败再降级 plus.io → FSM
 * - iOS：UTS 原生 MD5 优先；失败再 FSM；不再默认进会挂死的 plus.io
 * - 全程 15s 超时，避免「Computing checksum...」一直转圈
 */
import md5 from 'js-md5';
import { normalizeAppFilePath, computeFileMd5Native, getAppPlatform } from './appFileHelper.js';
import { computeFileMd5Ios, isIosNativeFileAvailable } from './iosNativeFile.js';

/**
 * 32 位小写 MD5
 * @param {string} str - 需要计算的字符串
 * @returns {string}
 */
export function md5Encode(str) {
  return md5(str)
}

/**
 * 32 位大写 MD5
 * @param {string} str - 需要计算的字符串
 * @returns {string}
 */
export function md5Upper(str) {
  return md5(str).toUpperCase()
}

/**
 * 16 位小写 MD5
 * @param {string} str - 需要计算的字符串
 * @returns {string}
 */
export function md516(str) {
  return md5(str).slice(8, 24)
}

// ==================== 文件 MD5（增量计算，适配大文件） ====================

/** 分片读取粒度（2MB） */
const READ_CHUNK_SIZE = 2 * 1024 * 1024;

/** MD5 计算超时（ms）；短视频正常应远小于此，超时即判死 */
const MD5_TIMEOUT_MS = 15000;

/**
 * 给 Promise 加超时；超时 reject，成功后清定时器避免泄漏
 * @param {Promise<any>} promise
 * @param {number} ms
 * @param {string} message
 * @returns {Promise<any>}
 */
function withTimeout(promise, ms, message) {
  let timer = null;
  const startedAt = Date.now();
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      console.warn("[iOS-Verify-4] MD5 TIMEOUT:", {
        ms,
        message: message || 'MD5 timeout',
        elapsedMs: Date.now() - startedAt,
        tip: "应出现 hideLoading + MD5 Error，且不应继续 createUploader",
      });
      reject(new Error(message || 'MD5 timeout'));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer != null) clearTimeout(timer);
  });
}

/**
 * 计算文件的真实 MD5
 * @description 分片读取文件二进制内容并增量计算 MD5，适配 H5 / 小程序 / App 端
 * - H5：fetch → ReadableStream → 增量更新
 * - Android App：Java 原生 → plus.io 降级
 * - iOS App：UTS 原生 MD5 优先 → FSM（不再默认 plus.io）
 * - 小程序：FileSystemManager.readFile(position, length) 精确切片 → 增量更新
 * @param {string} filePath - 文件路径（tempFilePath 或本地路径）
 * @param {number} [fileSize] - 文件大小（字节），H5 端可不传
 * @param {function} [onProgress] - 进度回调 (percent: number) => void
 * @returns {Promise<string>} 32 位小写十六进制 MD5
 */
export async function computeFileMd5(filePath, fileSize, onProgress) {
  return withTimeout(
    _computeFileMd5Inner(filePath, fileSize, onProgress),
    MD5_TIMEOUT_MS,
    'MD5 timeout',
  );
}

/**
 * 实际 MD5 计算（不含超时）
 * @private
 */
async function _computeFileMd5Inner(filePath, fileSize, onProgress) {
  /* App 端：根据平台选择 MD5 计算方式 */
  const platform = getAppPlatform();
  if (platform) {
    /* 统一处理所有 App 端路径（content:// URI、_doc/ 虚拟路径等），尽量用真实绝对路径 */
    let localPath = filePath;
    try {
      localPath = await normalizeAppFilePath(filePath);
      if (localPath !== filePath) {
        console.log('[computeFileMd5] 路径已转换:', filePath, '→', localPath);
      }
    } catch (e) {
      console.warn('[computeFileMd5] normalizeAppFilePath 失败:', e);
    }
    /* iOS：仅虚拟路径才 convert；真实绝对路径再 convert 会误拼进 www/ 导致 UTS 找不到文件 */
    if (
      platform === 'ios' &&
      !String(localPath).startsWith('/') &&
      typeof plus !== 'undefined' &&
      plus.io &&
      typeof plus.io.convertLocalFileSystemURL === 'function'
    ) {
      try {
        const converted = plus.io.convertLocalFileSystemURL(localPath);
        if (converted && converted !== localPath) {
          console.log('[computeFileMd5] convertLocalFileSystemURL:', localPath, '→', converted);
          localPath = converted.startsWith('file://') ? converted.substring(7) : converted;
        }
      } catch (e) {
        console.warn('[computeFileMd5] convertLocalFileSystemURL 失败:', e);
      }
    }

    if (platform === 'android') {
      /* Android：优先用 Java 原生 MessageDigest（性能最好），失败降级到 plus.io */
      try {
        return await computeFileMd5Native(localPath, fileSize, onProgress);
      } catch (e) {
        console.warn('[computeFileMd5] Java 原生 MD5 失败，降级到 plus.io:', e);
        return _computeMd5ByPlusIO(localPath, fileSize, onProgress);
      }
    }

    /* iOS：UTS 原生 MD5 优先（真机已确认 FSM 不可用、plus.io.FileReader 挂死） */
    if (isIosNativeFileAvailable()) {
      try {
        console.log('[iOS-Verify-4] MD5 try UTS native first:', { localPath, fileSize });
        const result = await computeFileMd5Ios(localPath);
        if (onProgress) onProgress(100);
        console.log('[iOS-Verify-4] MD5 UTS OK, hexLen=', result.md5 && result.md5.length, 'fileSize=', result.fileSize);
        return result.md5;
      } catch (e) {
        console.warn('[iOS-Verify-4] MD5 UTS FAIL → try FSM:', e);
        console.warn('[computeFileMd5] iOS UTS MD5 失败，尝试 FSM:', e);
      }
    } else {
      console.warn('[iOS-Verify-4] MD5 UTS unavailable, try FSM');
    }

    try {
      console.log('[iOS-Verify-3/4] MD5 try FSM:', { localPath, fileSize });
      const hex = await _computeMd5ByFSM(localPath, fileSize, onProgress);
      console.log('[iOS-Verify-4] MD5 FSM OK, hexLen=', hex && hex.length);
      return hex;
    } catch (e) {
      /* 真机 plus.io.FileReader 会挂死；不再降级，直接抛出让外层 15s/UI 处理 */
      console.warn('[iOS-Verify-4] MD5 FSM FAIL，不降级 plus.io（已知挂死）:', e);
      throw e;
    }
  }
  /* H5 环境（无 FileSystemManager） */
  const isH5 = typeof uni.getFileSystemManager !== 'function';
  if (isH5) {
    return _computeMd5H5(filePath, onProgress);
  }
  /* 小程序端：使用 FileSystemManager 分片读取 */
  return _computeMd5ByFSM(filePath, fileSize, onProgress);
}

/**
 * H5 端 MD5 计算
 * fetch 文件 → ReadableStream → js-md5 增量更新
 */
async function _computeMd5H5(filePath, onProgress) {
  const response = await fetch(filePath);
  const reader = response.body.getReader();
  /* 使用 js-md5 的流式 API：create 创建实例 → update 分块喂入 → hex 输出结果 */
  const md5Calc = md5.create();
  let loaded = 0;
  const total = Number(response.headers.get('Content-Length') || 0);

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    /* js-md5 的 update 支持 Uint8Array 参数 */
    md5Calc.update(new Uint8Array(value));
    loaded += value.length;
    if (total > 0 && onProgress) {
      onProgress(Math.min(99, Math.floor((loaded / total) * 100)));
    }
  }

  if (onProgress) onProgress(100);
  return md5Calc.hex();
}

/**
 * App 端 MD5 计算（plus.io 按范围读取）
 * 使用 FileReader.readAsArrayBuffer(file, start, length) 每次只读取 2MB，
 * 不将整个文件加载到内存，适用于几百 MB 的大视频文件
 *
 * 当 plus.io 无法解析路径时，自动降级使用 FileSystemManager 读取分片计算。
 */
async function _computeMd5ByPlusIO(filePath, fileSize, onProgress) {
  /* App 端处理 content:// URI —— 复制到私有目录变为可用路径 */
  if (filePath && filePath.startsWith('content://')) {
    try {
      const localPath = await normalizeAppFilePath(filePath);
      if (localPath && localPath !== filePath) {
        console.log('[computeFileMd5] content URI 已转为本地路径:', localPath);
        filePath = localPath;
      }
    } catch (e) {
      console.warn('[computeFileMd5] normalizeAppFilePath 失败，尝试继续:', e);
    }
  }

  /* 获取文件大小 */
  if (!fileSize) {
    try {
      fileSize = await _getFileSizePlusIO(filePath);
    } catch (e) {
      /* plus.io 获取失败，尝试 FileSystemManager */
      console.warn('[computeFileMd5] plus.io 获取文件大小失败，改用 FileSystemManager:', e);
      try {
        const fs = uni.getFileSystemManager();
        const stat = fs.statSync(filePath);
        fileSize = stat.size || 0;
      } catch (fsErr) {
        console.error('[computeFileMd5] FileSystemManager 也获取大小失败:', fsErr);
      }
    }
  }
  if (!fileSize) {
    throw new Error('无法获取文件大小');
  }

  const md5Calc = md5.create();
  let offset = 0;
  /* 标记 plus.io 是否可用，失败后降级到 FSM */
  let useFSM = false;

  while (offset < fileSize) {
    const readLen = Math.min(READ_CHUNK_SIZE, fileSize - offset);
    let chunk;
    try {
      if (!useFSM) {
        chunk = await _readChunkPlusIO(filePath, offset, readLen);
      } else {
        /* 已标记降级，直接使用 FSM */
        chunk = await _readFileChunkFSM(uni.getFileSystemManager(), filePath, offset, readLen);
      }
    } catch (e) {
      /* plus.io 读取失败，降级到 FileSystemManager */
      console.warn('[computeFileMd5] plus.io 读取分片失败，降级到 FileSystemManager:', e);
      useFSM = true;
      try {
        chunk = await _readFileChunkFSM(uni.getFileSystemManager(), filePath, offset, readLen);
      } catch (fsErr) {
        throw new Error(`读取文件分片失败（offset=${offset}）: ${fsErr.message}`);
      }
    }
    /* js-md5 的 update 支持 Uint8Array 参数 */
    md5Calc.update(new Uint8Array(chunk));
    offset += readLen;

    if (onProgress) {
      onProgress(Math.min(99, Math.floor((offset / fileSize) * 100)));
    }
  }

  if (onProgress) onProgress(100);
  return md5Calc.hex();
}

/**
 * 小程序端 MD5 计算（FileSystemManager 分片读取）
 */
async function _computeMd5ByFSM(filePath, fileSize, onProgress) {
  /* 每次重新算 MD5 时重置诊断计数，方便连续测多条视频 */
  _fsmVerifyLoggedCount = 0;
  let fs;
  try {
    fs = uni.getFileSystemManager();
  } catch (e) {
    throw new Error('当前环境不支持 FileSystemManager，无法计算文件 MD5');
  }

  /* 如果未传 fileSize，先获取 */
  if (!fileSize) {
    const stat = fs.statSync(filePath);
    fileSize = stat.size || 0;
  }
  if (!fileSize) {
    throw new Error('无法获取文件大小');
  }

  const md5Calc = md5.create();
  let offset = 0;

  while (offset < fileSize) {
    const readLen = Math.min(READ_CHUNK_SIZE, fileSize - offset);
    const chunk = await _readFileChunkFSM(fs, filePath, offset, readLen);
    /* js-md5 的 update 支持 Uint8Array 参数 */
    md5Calc.update(new Uint8Array(chunk));
    offset += readLen;

    if (onProgress) {
      onProgress(Math.min(99, Math.floor((offset / fileSize) * 100)));
    }
  }

  if (onProgress) onProgress(100);
  return md5Calc.hex();
}

// ==================== plus.io 文件读取（App 端专用） ====================

/**
 * 使用 plus.io 按范围读取文件分片
 * 通过 FileReader.readAsArrayBuffer(file, start, length) 只读取指定范围的字节，
 * 避免将整个大文件加载到内存
 * @param {string} filePath - 文件路径
 * @param {number} start - 起始偏移量（字节）
 * @param {number} length - 读取长度（字节）
 * @returns {Promise<ArrayBuffer>} 分片二进制数据
 */
function _readChunkPlusIO(filePath, start, length) {
  return new Promise((resolve, reject) => {
    const normalizedPath = _normalizePlusIOPath(filePath);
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
        reader.readAsArrayBuffer(file, start, length);
      }, (err) => {
        reject(new Error(`plus.io entry.file 失败: ${JSON.stringify(err)}`));
      });
    }, (err) => {
      reject(new Error(`plus.io resolveLocalFileSystemURL 失败: ${JSON.stringify(err)}, path=${normalizedPath}`));
    });
  });
}

/**
 * 使用 plus.io 获取文件大小
 * @param {string} filePath - 文件路径
 * @returns {Promise<number>} 文件大小（字节）
 */
function _getFileSizePlusIO(filePath) {
  return new Promise((resolve, reject) => {
    const normalizedPath = _normalizePlusIOPath(filePath);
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

// ==================== FileSystemManager 文件读取（小程序端） ====================

/** 诊断日志：FSM 分片读前几片是否 byteLength === length（避免刷屏） */
let _fsmVerifyLoggedCount = 0;

/**
 * 小程序端：使用 FileSystemManager.readFile(position, length) 精确切片
 * @returns {Promise<ArrayBuffer>}
 */
function _readFileChunkFSM(fs, filePath, offset, length) {
  return new Promise((resolve, reject) => {
    fs.readFile({
      filePath,
      /* 不传 encoding 返回 ArrayBuffer，支持 position/length 精确切片 */
      position: offset,
      length,
      success: (res) => {
        const data = res.data;
        const byteLength =
          data && typeof data.byteLength === 'number'
            ? data.byteLength
            : data && data.length != null
              ? data.length
              : -1;
        const match = byteLength === length;
        if (_fsmVerifyLoggedCount < 3 || !match) {
          _fsmVerifyLoggedCount += 1;
          console.log("[iOS-Verify-3] FSM readFile chunk:", {
            source: "md5",
            offset,
            expectLength: length,
            actualByteLength: byteLength,
            match,
            filePath,
            tip: match
              ? "本片长度匹配"
              : "长度不符：position/length 可能未生效或读了整文件",
          });
        }
        resolve(data);
      },
      fail: (err) => reject(new Error(`读取文件分片失败: ${err.errMsg || 'unknown'}`)),
    });
  });
}

// ==================== 工具函数 ====================

/**
 * 归一化文件路径，适配 plus.io API 要求
 * plus.io 需要绝对路径或 file:// 协议头
 * @description
 * - Android 11+ cache 路径可能需要特殊处理
 * - _doc、_www 等开头为 uni-app 私有目录，直接传 plus.io
 */
function _normalizePlusIOPath(filePath) {
  if (!filePath) return filePath;

  /* 已有协议头直接返回 */
  if (filePath.startsWith('file://') || filePath.startsWith('http://') || filePath.startsWith('https://')) {
    return filePath;
  }

  /* content:// URI 不加 file:// 前缀（plus.io 不支持，应在上游已转为本地路径） */
  if (filePath.startsWith('content://')) {
    return filePath;
  }

  /* Android 绝对路径补 file:// 前缀 */
  if (filePath.startsWith('/')) {
    return 'file://' + filePath;
  }

  /* _doc/ _www/ _downloads/ 等 uni-app 私有目录相对路径 */
  const privatePrefixes = ['_doc/', '_www/', '_downloads/', '_doc', '_www', '_downloads'];
  for (const prefix of privatePrefixes) {
    if (filePath.startsWith(prefix)) {
      return filePath;
    }
  }

  /* 其他未知相对路径，尝试作为 file:// 绝对路径处理 */
  return 'file://' + filePath;
}
