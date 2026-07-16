/**
 * iOS 原生文件能力适配层
 * @description 封装 cardiface-oss-put 的 nativeComputeFileMd5 / nativeReadFileChunk /
 * nativeCopyFile / nativeFileSize；标准基座无插件时运行时禁用。
 *
 * 注意：UTS 必须打进【自定义调试基座/正式包】。
 */
import {
  nativeComputeFileMd5 as utsComputeFileMd5,
  nativeReadFileChunk as utsReadFileChunk,
  nativeCopyFile as utsCopyFile,
  nativeFileSize as utsFileSize,
} from '@/uni_modules/cardiface-oss-put'

let _disabled = false
let _loggedWhy = false

function isBaseMissingError(err) {
  const msg = String(err?.errMsg || err?.message || err || '')
  /* 勿匹配 file not found：路径错误≠基座缺插件，否则会永久 disable UTS */
  return (
    msg.includes('基座') ||
    msg.includes('不包含') ||
    msg.includes('uni原生插件') ||
    msg.includes('native plugin') ||
    msg.includes('is not a function') ||
    msg.includes('iOS only') ||
    (msg.includes('unavailable') && !msg.includes('file'))
  )
}

/**
 * UTS FileHandle 只能吃真实绝对路径。
 * 已是 /var/... /private/... 时禁止再走 convertLocalFileSystemURL（会误拼进 www/）。
 * @param {string} filePath
 * @returns {string}
 */
export function toIosNativeFilePath(filePath) {
  if (!filePath) return ''
  let p = String(filePath).trim()
  if (p.startsWith('file://')) {
    p = p.substring(7)
  }
  /* 真实绝对路径：原样给原生 */
  if (p.startsWith('/')) {
    return p
  }
  /* _doc/ 等虚拟路径：仅此时尝试 convert */
  try {
    if (typeof plus !== 'undefined' && plus.io && typeof plus.io.convertLocalFileSystemURL === 'function') {
      const converted = plus.io.convertLocalFileSystemURL(p)
      if (converted) {
        const out = converted.startsWith('file://') ? converted.substring(7) : converted
        if (out.startsWith('/')) return out
      }
    }
  } catch (_) { }
  return p
}

function isIosRuntime() {
  try {
    return uni.getSystemInfoSync().platform === 'ios'
  } catch (_) {
    return false
  }
}

function logWhyOnce(reason) {
  if (_loggedWhy) return
  _loggedWhy = true
  console.warn('[iosNativeFile] UTS unavailable:', reason)
}

/**
 * 是否可用 iOS 原生文件 API
 */
export function isIosNativeFileAvailable() {
  if (_disabled) return false
  if (!isIosRuntime()) return false
  if (typeof utsComputeFileMd5 !== 'function') {
    logWhyOnce('nativeComputeFileMd5 is not a function')
    return false
  }
  return true
}

/** 运行时发现不可用后禁用，避免反复调用 */
export function disableIosNativeFile(reason) {
  if (_disabled) return
  _disabled = true
  console.warn('[iosNativeFile] disabled:', reason || '')
}

/**
 * 原生计算文件 MD5
 * @param {string} filePath
 * @returns {Promise<{ md5: string, fileSize: number }>}
 */
export function computeFileMd5Ios(filePath) {
  if (!isIosNativeFileAvailable()) {
    return Promise.reject(new Error('ios native MD5 unavailable'))
  }
  const nativePath = toIosNativeFilePath(filePath)
  return new Promise((resolve, reject) => {
    try {
      utsComputeFileMd5({
        filePath: nativePath,
        success: (res) => {
          const md5 = res?.md5 || ''
          if (!md5 || md5.length !== 32) {
            reject(new Error('ios native MD5 invalid result'))
            return
          }
          resolve({
            md5,
            fileSize: Number(res?.fileSize || 0),
          })
        },
        fail: (err) => {
          if (isBaseMissingError(err)) {
            disableIosNativeFile(err?.errMsg || err?.message)
          }
          reject(new Error(err?.errMsg || 'nativeComputeFileMd5 failed'))
        },
      })
    } catch (err) {
      if (isBaseMissingError(err)) {
        disableIosNativeFile(err?.message)
      }
      reject(new Error(err?.message || 'nativeComputeFileMd5 throw'))
    }
  })
}

/**
 * 原生按范围读分片 → Base64
 * @param {string} filePath
 * @param {number} offset
 * @param {number} size
 * @returns {Promise<{ base64: string, byteLength: number }>}
 */
export function readFileChunkIos(filePath, offset, size) {
  if (!isIosNativeFileAvailable()) {
    return Promise.reject(new Error('ios native readChunk unavailable'))
  }
  const nativePath = toIosNativeFilePath(filePath)
  return new Promise((resolve, reject) => {
    try {
      utsReadFileChunk({
        filePath: nativePath,
        offset: Math.floor(offset),
        size: Math.floor(size),
        success: (res) => {
          const base64 = res?.base64
          const byteLength = Number(res?.byteLength || 0)
          if (!base64 || typeof base64 !== 'string' || byteLength <= 0) {
            reject(new Error('ios native readChunk empty'))
            return
          }
          resolve({ base64, byteLength })
        },
        fail: (err) => {
          if (isBaseMissingError(err)) {
            disableIosNativeFile(err?.errMsg || err?.message)
          }
          reject(new Error(err?.errMsg || 'nativeReadFileChunk failed'))
        },
      })
    } catch (err) {
      if (isBaseMissingError(err)) {
        disableIosNativeFile(err?.message)
      }
      reject(new Error(err?.message || 'nativeReadFileChunk throw'))
    }
  })
}

/**
 * Base64 → ArrayBuffer（与 Android 分片读解码一致）
 * @param {string} b64
 * @param {number} [expectLength]
 * @returns {ArrayBuffer}
 */
export function base64ToArrayBuffer(b64, expectLength) {
  if (typeof uni !== 'undefined' && typeof uni.base64ToArrayBuffer === 'function') {
    const buffer = uni.base64ToArrayBuffer(b64)
    if (expectLength != null && buffer && buffer.byteLength !== expectLength) {
      throw new Error(
        `Base64 解码长度不匹配: 期望${expectLength}, 实际${buffer ? buffer.byteLength : 0}`,
      )
    }
    return buffer
  }
  if (typeof atob !== 'function') {
    throw new Error('atob unavailable')
  }
  const binary = atob(b64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  if (expectLength != null && bytes.byteLength !== expectLength) {
    throw new Error(
      `Base64 解码长度不匹配: 期望${expectLength}, 实际${bytes.byteLength}`,
    )
  }
  return bytes.buffer
}

/**
 * 原生读分片并转为 ArrayBuffer
 * @param {string} filePath
 * @param {number} offset
 * @param {number} size
 * @returns {Promise<ArrayBuffer>}
 */
export async function readFileChunkArrayBufferIos(filePath, offset, size) {
  const intSize = Math.floor(size)
  const { base64, byteLength } = await readFileChunkIos(filePath, offset, intSize)
  /* 末片可能短于请求长度；非末片应对齐 */
  const buffer = base64ToArrayBuffer(base64, byteLength)
  if (byteLength > intSize) {
    throw new Error(`ios native chunk too large: expect<=${intSize}, got=${byteLength}`)
  }
  return buffer
}

/**
 * 拷贝到 App Documents，返回绝对路径
 * @param {string} srcPath
 * @param {string} [destFileName]
 * @returns {Promise<string>}
 */
export function copyFileIos(srcPath, destFileName) {
  if (!isIosNativeFileAvailable()) {
    return Promise.reject(new Error('ios native copy unavailable'))
  }
  const nativeSrc = toIosNativeFilePath(srcPath)
  return new Promise((resolve, reject) => {
    try {
      utsCopyFile({
        srcPath: nativeSrc,
        destFileName: destFileName || undefined,
        success: (res) => {
          const path = res?.path
          if (!path) {
            reject(new Error('ios native copy empty path'))
            return
          }
          resolve(path)
        },
        fail: (err) => {
          if (isBaseMissingError(err)) {
            disableIosNativeFile(err?.errMsg || err?.message)
          }
          reject(new Error(err?.errMsg || 'nativeCopyFile failed'))
        },
      })
    } catch (err) {
      if (isBaseMissingError(err)) {
        disableIosNativeFile(err?.message)
      }
      reject(new Error(err?.message || 'nativeCopyFile throw'))
    }
  })
}

/**
 * 原生获取文件字节大小
 * @param {string} filePath
 * @returns {Promise<number>}
 */
export function fileSizeIos(filePath) {
  if (!isIosNativeFileAvailable()) {
    return Promise.reject(new Error('ios native fileSize unavailable'))
  }
  const nativePath = toIosNativeFilePath(filePath)
  return new Promise((resolve, reject) => {
    try {
      utsFileSize({
        filePath: nativePath,
        success: (res) => {
          const size = Number(res?.size || 0)
          if (size <= 0) {
            reject(new Error('ios native fileSize is 0'))
            return
          }
          resolve(size)
        },
        fail: (err) => {
          if (isBaseMissingError(err)) {
            disableIosNativeFile(err?.errMsg || err?.message)
          }
          reject(new Error(err?.errMsg || 'nativeFileSize failed'))
        },
      })
    } catch (err) {
      if (isBaseMissingError(err)) {
        disableIosNativeFile(err?.message)
      }
      reject(new Error(err?.message || 'nativeFileSize throw'))
    }
  })
}
