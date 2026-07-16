/**
 * 网络自适应上传配置模块
 * @description 按网络类型 + 平台选择写入参数与 OSS 分片大小建议值
 *
 * 设计原则：
 * - Android WiFi：4MB partSize + 128KB writeChunk，减少分片次数与 RTT 开销
 * - iOS WiFi：2MB partSize（ArrayBuffer 整片进内存；仅新传无锁时）
 * - Android 4G/5G：2MB partSize + 32KB writeChunk + 90s 超时（方案 2）
 * - 其余流量（2G/3G、iOS 流量、unknown）：512KB + 小 writeChunk，更稳
 * - 同一次 multipart（同一 ossUploadId）锁定 partSize，切网只换写入配置、不改分片尺寸
 * - httpBufferSize：配置预留；UTS / plus.android PUT 当前以 writeChunkSize 为准
 *
 * 配置表（新传建议）：
 * | 条件 | OSS Part | HTTP Buffer | 写入 Chunk | 单 Part 重试 | 超时 |
 * |------|----------|-------------|-----------|-------------|------|
 * | WiFi(Android) | 4MB | 256KB | 128KB | 3次 | 80s |
 * | WiFi(iOS) | 2MB | 同 WiFi 写入参数 | 128KB | 3次 | 80s |
 * | Android 4G/5G | 2MB | 128KB | 32KB | 3次 | 90s |
 * | 其余流量 / unknown | 512KB | 32KB | 8KB | 3次 | 80s |
 */

import { getAppPlatform } from './appFileHelper.js';

// ==================== 常量定义 ====================

/** 流量 / 默认 OSS 分片大小 512KB（弱网保守档；续传兜底） */
export const OSS_PART_SIZE = 512 * 1024;

/** Android / 非 iOS WiFi 建议 OSS 分片大小 4MB（须经 resolveSessionPartSize 锁定） */
export const WIFI_OSS_PART_SIZE = 4 * 1024 * 1024;

/** iOS WiFi 新传建议分片 2MB（续传仍跟已有尺寸） */
export const IOS_WIFI_OSS_PART_SIZE = 2 * 1024 * 1024;

/** Android 4G/5G 新传建议分片 2MB（方案 2） */
export const ANDROID_MOBILE_FAST_OSS_PART_SIZE = 2 * 1024 * 1024;

/** WiFi 网络配置 */
export const WIFI_CONFIG = {
  /** 新上传建议分片大小（会话内锁定后不再随网络变化） */
  ossPartSize: WIFI_OSS_PART_SIZE,
  /** HTTP 写入 buffer 大小：256KB（预留，PUT 主路径以 writeChunkSize 为准） */
  httpBufferSize: 256 * 1024,
  /** 单次写入 chunk 大小：128KB（UTS 可更大；Java 降级仍可接受） */
  writeChunkSize: 128 * 1024,
  /** 让出控制权的间隔：512KB */
  yieldInterval: 512 * 1024,
  /** 检查暂停状态的间隔：256KB */
  checkInterval: 256 * 1024,
  /** 日志打印间隔：512KB */
  logInterval: 512 * 1024,
  /** 显式 flush 间隔：512KB */
  flushInterval: 512 * 1024,
  /** 单分片最大重试次数 */
  maxPartRetry: 3,
  /** 分片重试递增间隔（毫秒） */
  partRetryDelays: [1000, 3000, 5000],
  /** 单分片上传超时时间（毫秒） */
  partUploadTimeout: 80 * 1000,
};

/**
 * Android 4G/5G 快档：2MB 分片 + 中等写入块 + 90s 超时
 * @description 仅新开传锁定；切网不改已锁 partSize
 */
export const MOBILE_FAST_ANDROID = {
  ossPartSize: ANDROID_MOBILE_FAST_OSS_PART_SIZE,
  httpBufferSize: 128 * 1024,
  writeChunkSize: 32 * 1024,
  yieldInterval: 128 * 1024,
  checkInterval: 64 * 1024,
  logInterval: 256 * 1024,
  flushInterval: 256 * 1024,
  maxPartRetry: 3,
  partRetryDelays: [2000, 4000, 6000],
  partUploadTimeout: 90 * 1000,
};

/** 弱网 / 其余流量档（2G/3G、iOS 流量、unknown、none） */
export const MOBILE_WEAK = {
  /** 新上传建议分片大小（会话内锁定后不再随网络变化） */
  ossPartSize: OSS_PART_SIZE,
  /** HTTP 写入 buffer 大小：32KB */
  httpBufferSize: 32 * 1024,
  /** 单次写入 chunk 大小：8KB */
  writeChunkSize: 8 * 1024,
  /** 让出控制权的间隔：32KB */
  yieldInterval: 32 * 1024,
  /** 检查暂停状态的间隔：16KB */
  checkInterval: 16 * 1024,
  /** 日志打印间隔：64KB */
  logInterval: 64 * 1024,
  /** 显式 flush 间隔：64KB */
  flushInterval: 64 * 1024,
  /** 单分片最大重试次数 */
  maxPartRetry: 3,
  /** 分片重试递增间隔（毫秒） */
  partRetryDelays: [1000, 3000, 5000],
  /** 单分片上传超时时间（毫秒） */
  partUploadTimeout: 80 * 1000,
};

/** @deprecated 请用 MOBILE_WEAK；保留别名兼容旧引用 */
export const MOBILE_CONFIG = MOBILE_WEAK;

/** 网络类型枚举 */
export const NETWORK_TYPE = {
  WIFI: 'wifi',
  MOBILE_2G: '2g',
  MOBILE_3G: '3g',
  MOBILE_4G: '4g',
  MOBILE_5G: '5g',
  UNKNOWN: 'unknown',
  NONE: 'none',
};

// ==================== 网络检测 ====================

/**
 * 通过 Android 原生 API 同步获取网络类型
 * @description uni-app 不提供 getNetworkTypeSync，使用 plus.android 调用
 *              Android ConnectivityManager + TelephonyManager 常量映射
 * @private
 * @returns {string} 网络类型
 */
function _getAndroidNetworkTypeSync() {
  try {
    const main = plus.android.runtimeMainActivity();
    const cm = main.getSystemService('connectivity');
    if (!cm) return NETWORK_TYPE.UNKNOWN;
    plus.android.importClass(cm);

    const activeInfo = cm.getActiveNetworkInfo();
    if (!activeInfo) return NETWORK_TYPE.NONE;
    plus.android.importClass(activeInfo);

    if (!activeInfo.isConnected()) return NETWORK_TYPE.NONE;

    const type = activeInfo.getType();
    // ConnectivityManager.TYPE_WIFI = 1
    if (type === 1) return NETWORK_TYPE.WIFI;

    const subType = activeInfo.getSubtype();
    // TelephonyManager.NETWORK_TYPE_* → 2g/3g/4g/5g 映射
    switch (subType) {
      // 2G: GPRS(1) EDGE(2) CDMA(4) 1xRTT(7) IDEN(11)
      case 1: case 2: case 4: case 7: case 11:
        return NETWORK_TYPE.MOBILE_2G;
      // 3G: UMTS(3) EVDO_0(5) EVDO_A(6) HSDPA(8) HSUPA(9) HSPA(10) EVDO_B(12) HSPAP(15)
      case 3: case 5: case 6: case 8: case 9: case 10: case 12: case 15:
        return NETWORK_TYPE.MOBILE_3G;
      // 4G: LTE(13)
      case 13:
        return NETWORK_TYPE.MOBILE_4G;
      // 5G: NR(20, Android 10+)
      case 20:
        return NETWORK_TYPE.MOBILE_5G;
      default:
        return NETWORK_TYPE.UNKNOWN;
    }
  } catch (e) {
    return NETWORK_TYPE.UNKNOWN;
  }
}

/**
 * 判断网络类型是否为 WiFi
 * @param {string} networkType - uni.getNetworkType() 返回的网络类型
 * @returns {boolean}
 */
export function isWifiNetwork(networkType) {
  return networkType === NETWORK_TYPE.WIFI;
}

/**
 * 判断网络类型是否为移动流量（2G/3G/4G/5G）
 * @param {string} networkType - uni.getNetworkType() 返回的网络类型
 * @returns {boolean}
 */
export function isMobileNetwork(networkType) {
  return [
    NETWORK_TYPE.MOBILE_2G,
    NETWORK_TYPE.MOBILE_3G,
    NETWORK_TYPE.MOBILE_4G,
    NETWORK_TYPE.MOBILE_5G,
  ].includes(networkType);
}

/**
 * 是否为 Android 好流量（4G / 5G），可走快档
 * @param {string} networkType
 * @returns {boolean}
 */
export function isAndroidFastMobileNetwork(networkType) {
  return (
    networkType === NETWORK_TYPE.MOBILE_4G ||
    networkType === NETWORK_TYPE.MOBILE_5G
  );
}

/**
 * 获取当前网络类型
 * @returns {Promise<string>} 网络类型：wifi / 2g / 3g / 4g / 5g / none / unknown
 */
export async function getCurrentNetworkType() {
  try {
    const res = await uni.getNetworkType();
    return res.networkType || NETWORK_TYPE.UNKNOWN;
  } catch (e) {
    console.warn('[NetworkUploadConfig] getNetworkType failed:', e);
    return NETWORK_TYPE.UNKNOWN;
  }
}

/**
 * 同步获取当前网络类型
 * @description uni-app 不提供 getNetworkTypeSync，降级策略：
 *   1. 尝试 uni.getNetworkTypeSync（部分平台可能支持）
 *   2. Android 原生 ConnectivityManager（plus.android）
 *   3. 返回 unknown
 * @returns {string} 网络类型
 */
export function getCurrentNetworkTypeSync() {
  // 1. 尝试 uni-app 同步 API（部分平台可能支持）
  try {
    if (typeof uni.getNetworkTypeSync === 'function') {
      const res = uni.getNetworkTypeSync();
      return res.networkType || NETWORK_TYPE.UNKNOWN;
    }
  } catch (e) {
    // uni-app 同步 API 不可用，继续尝试其他方式
  }

  // 2. Android 原生 API（plus.android）
  try {
    if (typeof plus !== 'undefined' && plus.android) {
      return _getAndroidNetworkTypeSync();
    }
  } catch (e) {
    // plus.android 不可用，继续降级
  }

  // 3. 降级为 unknown
  return NETWORK_TYPE.UNKNOWN;
}

// ==================== 配置选择 ====================

/**
 * 解析上传运行平台（ios / android / null）
 * @param {string} [platform] - 显式传入时优先
 * @returns {string|null}
 */
function _resolveUploadPlatform(platform) {
  if (platform === 'ios' || platform === 'android') return platform;
  try {
    return getAppPlatform();
  } catch (e) {
    return null;
  }
}

/**
 * 根据网络类型 + 平台获取上传配置（写入参数 + 建议 partSize，同一套条件）
 * @param {string} networkType - 网络类型
 * @param {string} [platform] - ios / android；不传则探测
 * @returns {Object} 上传配置对象
 */
export function getUploadConfigByNetwork(networkType, platform) {
  const plat = _resolveUploadPlatform(platform);

  /* WiFi：iOS 锁 2MB partSize，写入参数与 Android WiFi 相同 */
  if (isWifiNetwork(networkType)) {
    if (plat === 'ios') {
      const iosWifiConfig = {
        ...WIFI_CONFIG,
        ossPartSize: IOS_WIFI_OSS_PART_SIZE,
      };
      console.log(
        `[NetworkUploadConfig] iOS WiFi，使用加速配置 ` +
        `(part=${iosWifiConfig.ossPartSize / 1024}KB, buffer=${iosWifiConfig.httpBufferSize / 1024}KB, ` +
        `chunk=${iosWifiConfig.writeChunkSize / 1024}KB, timeout=${iosWifiConfig.partUploadTimeout / 1000}s)`
      );
      return iosWifiConfig;
    }
    console.log(
      `[NetworkUploadConfig] WiFi 网络，使用加速配置 ` +
      `(part=${WIFI_CONFIG.ossPartSize / 1024}KB, buffer=${WIFI_CONFIG.httpBufferSize / 1024}KB, ` +
      `chunk=${WIFI_CONFIG.writeChunkSize / 1024}KB, timeout=${WIFI_CONFIG.partUploadTimeout / 1000}s)`
    );
    return WIFI_CONFIG;
  }

  /* Android 4G/5G：快档 2MB + 32KB writeChunk + 90s */
  if (plat === 'android' && isAndroidFastMobileNetwork(networkType)) {
    console.log(
      `[NetworkUploadConfig] Android ${networkType}，使用快档配置 ` +
      `(part=${MOBILE_FAST_ANDROID.ossPartSize / 1024}KB, buffer=${MOBILE_FAST_ANDROID.httpBufferSize / 1024}KB, ` +
      `chunk=${MOBILE_FAST_ANDROID.writeChunkSize / 1024}KB, timeout=${MOBILE_FAST_ANDROID.partUploadTimeout / 1000}s)`
    );
    return MOBILE_FAST_ANDROID;
  }

  /* 其余流量 / unknown / none：弱网保守档 */
  console.log(
    `[NetworkUploadConfig] ${networkType} 网络（plat=${plat || 'unknown'}），使用保守配置 ` +
    `(part=${MOBILE_WEAK.ossPartSize / 1024}KB, buffer=${MOBILE_WEAK.httpBufferSize / 1024}KB, ` +
    `chunk=${MOBILE_WEAK.writeChunkSize / 1024}KB, timeout=${MOBILE_WEAK.partUploadTimeout / 1000}s)`
  );
  return MOBILE_WEAK;
}

/**
 * 按当前网络（+ 平台）建议的 OSS 分片大小（仅用于新上传；不得覆盖已锁定会话）
 * @param {string} [networkType] - 不传则同步探测
 * @param {string} [platform] - ios / android；不传则探测
 * @returns {number} 字节
 */
export function getOssPartSizeByNetwork(networkType, platform) {
  const type = networkType || getCurrentNetworkTypeSync();
  return getUploadConfigByNetwork(type, platform).ossPartSize || OSS_PART_SIZE;
}

/**
 * 解析本次 multipart 会话应锁定的 partSize
 * @description OSS 要求除最后一片外尺寸一致；续传必须跟随已有分片；
 *              已锁定值优先于当前网络/平台建议，切网与跨端续传不得改尺寸
 * @param {Object} [options]
 * @param {number} [options.lockedPartSize] - 实例/本地已锁定的分片大小
 * @param {Array<{size?: number}>} [options.uploadedParts] - 后端已上传分片
 * @param {string} [options.networkType] - 新上传时用于选建议值
 * @param {string} [options.platform] - ios / android；仅无锁且无已传分片时参与建议
 * @returns {number}
 */
export function resolveSessionPartSize(options = {}) {
  const uploadedParts = options.uploadedParts || [];
  if (uploadedParts.length > 0) {
    const existingSize = Number(uploadedParts[0]?.size) || 0;
    if (existingSize > 0) {
      return existingSize;
    }
  }

  const locked = Number(options.lockedPartSize) || 0;
  if (locked > 0) {
    return locked;
  }

  return getOssPartSizeByNetwork(options.networkType, options.platform);
}

/**
 * 获取当前网络的上传配置
 * @returns {Promise<Object>} 当前网络的上传配置
 */
export async function getCurrentUploadConfig() {
  const networkType = await getCurrentNetworkType();
  return getUploadConfigByNetwork(networkType);
}

/**
 * 同步获取当前网络的上传配置
 * @returns {Object} 当前网络的上传配置
 */
export function getCurrentUploadConfigSync() {
  const networkType = getCurrentNetworkTypeSync();
  return getUploadConfigByNetwork(networkType);
}

// ==================== 网络监听 ====================

/** 网络状态变化回调列表 */
const _networkChangeCallbacks = new Set();

/** 当前缓存的网络类型 */
let _cachedNetworkType = null;

/** 是否已注册网络监听 */
let _networkListenerRegistered = false;

/**
 * 注册网络状态变化监听
 * @description 网络切换时（WiFi ↔ 流量）自动通知所有订阅者
 */
export function registerNetworkListener() {
  if (_networkListenerRegistered) return;
  
  try {
    uni.onNetworkStatusChange((res) => {
      const newType = res.networkType || NETWORK_TYPE.UNKNOWN;
      const oldType = _cachedNetworkType;
      
      console.log(`[NetworkUploadConfig] 网络切换: ${oldType} → ${newType}`);
      
      /* 只有网络类型真正变化时才触发回调 */
      if (oldType !== newType) {
        _cachedNetworkType = newType;
        
        /* 通知所有订阅者（含平台选型，避免 Android 4G/5G 错配弱网写入参数） */
        const newConfig = getUploadConfigByNetwork(newType);
        _networkChangeCallbacks.forEach((callback) => {
          try {
            callback({
              oldType,
              newType,
              newConfig,
              isWifiToMobile: isWifiNetwork(oldType) && isMobileNetwork(newType),
              isMobileToWifi: isMobileNetwork(oldType) && isWifiNetwork(newType),
            });
          } catch (e) {
            console.warn('[NetworkUploadConfig] callback error:', e);
          }
        });
      }
    });
    
    _networkListenerRegistered = true;
    console.log('[NetworkUploadConfig] 网络监听已注册');
  } catch (e) {
    console.warn('[NetworkUploadConfig] onNetworkStatusChange failed:', e);
  }
}

/**
 * 取消网络状态变化监听
 */
export function unregisterNetworkListener() {
  try {
    uni.offNetworkStatusChange();
    _networkListenerRegistered = false;
    _networkChangeCallbacks.clear();
    console.log('[NetworkUploadConfig] 网络监听已取消');
  } catch (e) {
    console.warn('[NetworkUploadConfig] offNetworkStatusChange failed:', e);
  }
}

/**
 * 订阅网络状态变化
 * @param {Function} callback - 网络变化时的回调函数
 * @returns {Function} 取消订阅的函数
 */
export function subscribeNetworkChange(callback) {
  /* 确保监听已注册 */
  registerNetworkListener();
  
  _networkChangeCallbacks.add(callback);
  
  /* 初始化缓存的网络类型 */
  if (_cachedNetworkType === null) {
    _cachedNetworkType = getCurrentNetworkTypeSync();
  }
  
  /* 返回取消订阅函数 */
  return () => {
    _networkChangeCallbacks.delete(callback);
  };
}

// ==================== 导出默认配置获取器 ====================

export default {
  OSS_PART_SIZE,
  WIFI_OSS_PART_SIZE,
  IOS_WIFI_OSS_PART_SIZE,
  ANDROID_MOBILE_FAST_OSS_PART_SIZE,
  WIFI_CONFIG,
  MOBILE_FAST_ANDROID,
  MOBILE_WEAK,
  MOBILE_CONFIG,
  NETWORK_TYPE,
  isWifiNetwork,
  isMobileNetwork,
  isAndroidFastMobileNetwork,
  getCurrentNetworkType,
  getCurrentNetworkTypeSync,
  getUploadConfigByNetwork,
  getOssPartSizeByNetwork,
  resolveSessionPartSize,
  getCurrentUploadConfig,
  getCurrentUploadConfigSync,
  registerNetworkListener,
  unregisterNetworkListener,
  subscribeNetworkChange,
};
