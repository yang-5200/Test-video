/**
 * OSS 原生异步 PUT 适配层（Android / iOS）
 * 封装 UTS 插件 cardiface-oss-put；标准基座无插件时运行时禁用。
 *
 * 注意：UTS 必须打进【自定义调试基座/正式包】。
 */
import {
  putOssPart as utsPutOssPart,
  abortOssPut as utsAbortOssPut,
  isOssPutBusy as utsIsOssPutBusy,
} from '@/uni_modules/cardiface-oss-put'

let _disabled = false
let _loggedWhy = false

function isBaseMissingError(err) {
  const msg = String(err?.errMsg || err?.message || err || '')
  /* 勿匹配 file not found：路径错误≠基座缺插件 */
  return (
    msg.includes('基座') ||
    msg.includes('不包含') ||
    msg.includes('uni原生插件') ||
    msg.includes('native plugin') ||
    msg.includes('is not a function') ||
    (msg.includes('unavailable') && !msg.includes('file'))
  )
}

function getRuntimePlatform() {
  try {
    return uni.getSystemInfoSync().platform
  } catch (_) {
    return ''
  }
}

/** 标准调试基座包名特征（Android） */
function isStandardHBuilderBase() {
  try {
    // #ifdef APP-PLUS
    if (typeof plus !== 'undefined' && plus.android) {
      const main = plus.android.runtimeMainActivity()
      const name = plus.android.invoke(main, 'getPackageName')
      if (name && String(name).indexOf('io.dcloud.HBuilder') >= 0) {
        return true
      }
    }
    return false
    // #endif
  } catch (_) {
    return false
  }
}

/**
 * 是否可用原生异步 PUT
 * Android / iOS 自定义基座均可；iOS 必须走原生（XHR ArrayBuffer 会空 body）
 */
export function isNativeOssPutAvailable() {
  if (_disabled) return false
  const platform = getRuntimePlatform()
  if (platform !== 'android' && platform !== 'ios') return false
  if (typeof utsPutOssPart !== 'function') {
    logWhyOnce('utsPutOssPart is not a function (module export missing)')
    return false
  }
  if (platform === 'android' && isStandardHBuilderBase()) {
    logWhyOnce('running on standard HBuilder base (io.dcloud.HBuilder) — need custom debug base')
    return false
  }
  return true
}

function logWhyOnce(reason) {
  if (_loggedWhy) return
  _loggedWhy = true
  console.warn('[ossNativePut] UTS unavailable:', reason)
}

/** 运行时发现基座无插件后禁用 */
export function disableNativeOssPut(reason) {
  if (_disabled) return
  _disabled = true
  console.warn('[ossNativePut] disabled:', reason || '')
}

/**
 * @param {Object} options
 * @returns {Promise<{ statusCode: number, transferred: number }>}
 */
export async function putOssPartAsync(options) {
  if (!isNativeOssPutAvailable()) {
    return Promise.reject(new Error('native putOssPart unavailable'))
  }
  /* pause→resume 时上一笔可能尚未出 finally；先等 busy 清掉，超时再 abort 放行 */
  await waitNativeOssPutIdle(3000)
  return new Promise((resolve, reject) => {
    try {
      utsPutOssPart({
        filePath: options.filePath,
        offset: options.offset,
        size: options.size,
        url: options.url,
        connectTimeout: options.connectTimeout,
        readTimeout: options.readTimeout,
        writeChunkSize: options.writeChunkSize,
        progressInterval: options.progressInterval,
        onProgress: options.onProgress,
        success: (res) => {
          resolve({
            statusCode: res?.statusCode ?? 0,
            transferred: res?.transferred ?? 0,
          })
        },
        fail: (err) => {
          if (isBaseMissingError(err)) {
            disableNativeOssPut(err?.errMsg || err?.message)
          }
          const e = new Error(err?.errMsg || 'putOssPart failed')
          e.errCode = err?.errCode
          e.aborted = !!err?.aborted
          e.statusCode = err?.statusCode
          e.baseMissing = isBaseMissingError(err)
          e.busy = String(err?.errMsg || '').includes('busy') || err?.errCode === 1090
          reject(e)
        },
      })
    } catch (err) {
      if (isBaseMissingError(err)) {
        disableNativeOssPut(err?.message)
      }
      const e = new Error(err?.message || 'putOssPart throw')
      e.baseMissing = isBaseMissingError(err)
      reject(e)
    }
  })
}

/** pause 时立刻 disconnect，不阻塞 JS */
export function abortNativeOssPut() {
  if (_disabled || typeof utsAbortOssPut !== 'function') return
  try {
    utsAbortOssPut()
  } catch (e) {
    console.warn('[ossNativePut] abortOssPut error:', e?.message || e)
  }
}

export function isNativeOssPutBusy() {
  if (_disabled || typeof utsIsOssPutBusy !== 'function') return false
  try {
    return !!utsIsOssPutBusy()
  } catch (_) {
    return false
  }
}

/**
 * 等待原生 PUT 空闲；超时则 abort 一次再返回（配合 iOS abort 清 busy）
 * @param {number} maxMs
 */
export function waitNativeOssPutIdle(maxMs = 3000) {
  if (!isNativeOssPutAvailable() || !isNativeOssPutBusy()) {
    return Promise.resolve()
  }
  const start = Date.now()
  return new Promise((resolve) => {
    const tick = () => {
      if (!isNativeOssPutBusy()) {
        resolve()
        return
      }
      if (Date.now() - start >= maxMs) {
        console.warn('[ossNativePut] still busy after wait, force abort')
        abortNativeOssPut()
        resolve()
        return
      }
      setTimeout(tick, 50)
    }
    tick()
  })
}
