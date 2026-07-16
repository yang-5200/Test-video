/**
 * App 端文件路径处理工具
 * @description 统一处理 Android content:// URI（系统照片选择器返回的格式）
 * 将内容 URI 复制为本地私有目录文件路径，供 MD5 计算和分片上传使用
 * 兼容 Android 和 iOS 双平台
 */

/**
 * 获取当前 App 运行平台
 * @description 通过 plus.os.name 判断当前是 Android 还是 iOS
 * @returns {'android' | 'ios' | null} 非 App 环境返回 null
 */
export function getAppPlatform() {
  if (typeof plus === 'undefined') return null;
  if (plus.os && plus.os.name) {
    return plus.os.name.toLowerCase();
  }
  /* 兜底：检查 plus.android / plus.ios 子对象是否存在 */
  if (typeof plus.android !== 'undefined') return 'android';
  if (typeof plus.ios !== 'undefined') return 'ios';
  return null;
}

/**
 * 判断是否为 Android content:// URI
 * @param {string} path - 文件路径
 * @returns {boolean}
 */
export function isContentUri(path) {
  return typeof path === 'string' && path.startsWith('content://');
}

/**
 * 将 Android content:// URI 复制为本地文件
 * 使用 ContentResolver.openInputStream 获取输入流 → FileOutputStream 写入缓存目录
 *
 * @param {string} contentUri - Android content:// URI
 * @param {string} [suffix='.mp4'] - 文件后缀
 * @param {function} [onProgress] - 进度回调 (percent) => void
 * @returns {Promise<{path: string, size: number, fileName: string}>}
 */
export function copyContentUriToFile(contentUri, suffix = '.mp4', onProgress) {
  return new Promise((resolve, reject) => {
    let inputStream = null;
    let fos = null;

    try {
      const main = plus.android.runtimeMainActivity();

      /* 获取 ContentResolver 并注册其类方法 */
      const resolver = plus.android.invoke(main, 'getContentResolver');
      plus.android.importClass(resolver);

      /* 解析 URI */
      const Uri = plus.android.importClass('android.net.Uri');
      const uri = Uri.parse(contentUri);

      /* 打开输入流 */
      inputStream = resolver.openInputStream(uri);
      if (!inputStream) {
        reject(new Error('无法打开视频输入流（openInputStream 返回空）'));
        return;
      }
      plus.android.importClass(inputStream);

      /* 在应用缓存目录创建输出文件 */
      const cacheDir = plus.android.invoke(main, 'getExternalCacheDir');
      const fileName = `temp_video_${Date.now()}${suffix}`;
      const File = plus.android.importClass('java.io.File');
      const outFile = new File(cacheDir, fileName);
      const absPath = outFile.getAbsolutePath();

      const FileOutputStream = plus.android.importClass('java.io.FileOutputStream');
      fos = new FileOutputStream(outFile);
      plus.android.importClass(fos);

      /* 方式1：FileUtils.copy（Android 10+ / API 29+，最高效） */
      let copied = false;
      try {
        const FileUtils = plus.android.importClass('android.os.FileUtils');
        FileUtils.copy(inputStream, fos);
        copied = true;
        console.log('[appFileHelper] FileUtils.copy 成功');
      } catch (fuErr) {
        console.warn('[appFileHelper] FileUtils.copy 不可用，尝试 Channels 方式:', fuErr.message || fuErr);
      }

      /* 方式2：Channels.newChannel + FileChannel.transferFrom（无需手动创建 byte[]） */
      if (!copied) {
        try {
          const Channels = plus.android.importClass('java.nio.channels.Channels');
          const srcChannel = Channels.newChannel(inputStream);
          plus.android.importClass(srcChannel);
          const destChannel = fos.getChannel();
          plus.android.importClass(destChannel);

          /* 分批传输，每批最多 4MB，直到传输量为 0 */
          let total = 0;
          let n;
          do {
            n = destChannel.transferFrom(srcChannel, total, 4 * 1024 * 1024);
            total += n;
          } while (n > 0);

          destChannel.close();
          srcChannel.close();
          copied = true;
          console.log('[appFileHelper] Channels copy 成功, 总字节数=', total);
        } catch (chErr) {
          console.warn('[appFileHelper] Channels copy 失败，尝试逐字节方式:', chErr.message || chErr);
        }
      }

      /* 方式3：逐字节复制（最慢但兼容性最好，最后兜底） */
      if (!copied) {
        console.log('[appFileHelper] 使用逐字节复制（可能较慢）');
        let b;
        while ((b = inputStream.read()) !== -1) {
          fos.write(b);
        }
        copied = true;
        console.log('[appFileHelper] 逐字节复制成功');
      }

      /* 关闭流 */
      inputStream.close();
      fos.close();
      inputStream = null;
      fos = null;

      /* 获取文件大小 */
      const fileSize = outFile.length();

      if (onProgress) onProgress(100);

      console.log('[appFileHelper] 复制完成:', absPath, 'size:', fileSize);

      resolve({
        path: absPath,
        size: fileSize,
        fileName,
      });
    } catch (e) {
      /* 确保流被关闭 */
      if (inputStream) { try { inputStream.close(); } catch (e2) {} }
      if (fos) { try { fos.close(); } catch (e2) {} }
      reject(new Error(`复制 content URI 出错: ${e.message || e}`));
    }
  });
}

/**
 * 将 plus.io 虚拟路径（_doc/, _www/ 等）解析为真实文件系统绝对路径
 * Java File 类只能操作真实路径，无法识别 plus.io 虚拟路径
 * @param {string} filePath - plus.io 虚拟路径
 * @returns {Promise<string>} 真实绝对路径（如 /storage/emulated/0/...）
 */
function resolvePlusIOPath(filePath) {
  return new Promise((resolve, reject) => {
    plus.io.resolveLocalFileSystemURL(filePath, (entry) => {
      /* toLocalURL 返回 file:///storage/... 格式 */
      let url;
      try {
        url = entry.toLocalURL();
      } catch (e) {
        url = entry.fullPath || '';
      }
      if (!url) {
        reject(new Error(`无法获取本地路径: ${filePath}`));
        return;
      }
      /* 去掉 file:// 前缀，得到真实路径 */
      const realPath = url.startsWith('file://') ? url.substring(7) : url;
      console.log('[appFileHelper] plus.io 路径已解析:', filePath, '→', realPath);
      resolve(realPath);
    }, (err) => {
      reject(new Error(`plus.io 解析路径失败: ${filePath}, ${JSON.stringify(err)}`));
    });
  });
}

/**
 * 统一处理 App 端文件路径
 * - content:// URI → 复制到缓存目录，返回真实路径
 * - _doc/ _www/ 等 plus.io 虚拟路径 → 解析为真实路径
 * - 普通路径 → 直接返回
 *
 * @param {string} filePath - 原始文件路径
 * @param {function} [onProgress] - 复制进度回调
 * @returns {Promise<string>} 可用的本地真实文件路径
 */
export async function normalizeAppFilePath(filePath, onProgress) {
  if (!filePath) return filePath;

  /* content:// URI：复制到缓存目录 */
  if (isContentUri(filePath)) {
    console.log('[appFileHelper] 检测到 content URI，正在复制到缓存目录:', filePath);
    const result = await copyContentUriToFile(filePath, '.mp4', onProgress);
    console.log('[appFileHelper] 复制完成:', result.path, 'size:', result.size);
    return result.path;
  }

  /* plus.io 虚拟路径（_doc/, _www/ 等）：解析为真实路径 */
  if (filePath.startsWith('_doc/') || filePath.startsWith('_www/') ||
      filePath.startsWith('_downloads/') || filePath.startsWith('_doc') ||
      filePath.startsWith('_www') || filePath.startsWith('_downloads')) {
    try {
      return await resolvePlusIOPath(filePath);
    } catch (e) {
      console.warn('[appFileHelper] 解析 plus.io 路径失败，返回原路径:', e);
      return filePath;
    }
  }

  return filePath;
}

/**
 * 使用 Java 原生 MessageDigest + FileChannel.map 计算文件 MD5（仅 Android）
 * 用内存映射文件方式读取，避免通过 JS-Java 桥创建/传递 byte[]
 * iOS 不存在 plus.android，调用方应先判断平台
 *
 * @param {string} filePath - 本地文件绝对路径
 * @param {number} [fileSize] - 文件大小（字节）
 * @param {function} [onProgress] - 进度回调 (percent) => void
 * @returns {Promise<string>} 32 位小写十六进制 MD5
 */
export function computeFileMd5Native(filePath, fileSize, onProgress) {
  /* iOS 不存在 plus.android，直接拒绝 */
  if (getAppPlatform() !== 'android') {
    return Promise.reject(new Error('computeFileMd5Native 仅支持 Android 平台'));
  }
  return new Promise((resolve, reject) => {
    let fis = null;
    try {
      const File = plus.android.importClass('java.io.File');
      const file = new File(filePath);

      if (!file.exists()) {
        reject(new Error(`文件不存在: ${filePath}`));
        return;
      }

      const FileInputStream = plus.android.importClass('java.io.FileInputStream');
      fis = new FileInputStream(file);
      plus.android.importClass(fis);

      const channel = fis.getChannel();
      plus.android.importClass(channel);

      /* 始终用 Java FileChannel 获取真实文件大小（传入的 fileSize 可能不准确或为小数） */
      const totalSize = Math.floor(channel.size());

      const MessageDigest = plus.android.importClass('java.security.MessageDigest');
      const digest = MessageDigest.getInstance('MD5');

      /* 用内存映射方式分块读取文件，每块 8MB */
      const chunkSize = 8 * 1024 * 1024;
      let offset = 0;

      /* FileChannel.MapMode.READ_ONLY 枚举值 */
      const FileChannel = plus.android.importClass('java.nio.channels.FileChannel');
      const mapMode = FileChannel.MapMode.READ_ONLY;

      while (offset < totalSize) {
        /* 确保所有参数为整数（Java FileChannel.map 需要 long 类型参数） */
        const mapLen = Math.floor(Math.min(chunkSize, totalSize - offset));
        if (mapLen <= 0) break;
        /* 内存映射：channel.map(mode, position, size) → MappedByteBuffer */
        const mappedBuffer = channel.map(mapMode, offset, mapLen);
        /* MessageDigest.update(ByteBuffer) — 直接传 Java 对象，不走 byte[] */
        digest.update(mappedBuffer);
        offset += mapLen;

        if (onProgress && totalSize > 0) {
          onProgress(Math.min(99, Math.floor((offset / totalSize) * 100)));
        }
      }

      channel.close();
      fis.close();
      fis = null;

      /* 获取 MD5 结果 */
      const md5Bytes = digest.digest();
      if (onProgress) onProgress(100);

      /* 用 BigInteger 将 byte[] 转为十六进制字符串 */
      const BigInteger = plus.android.importClass('java.math.BigInteger');
      const bigInt = new BigInteger(1, md5Bytes);
      let hex = bigInt.toString(16);

      /* 补齐前导零到 32 位 */
      while (hex.length < 32) {
        hex = '0' + hex;
      }

      console.log('[appFileHelper] MD5 计算完成:', hex, '文件大小:', totalSize);
      resolve(hex);
    } catch (e) {
      if (fis) { try { fis.close(); } catch (e2) {} }
      reject(new Error(`Java 原生 MD5 计算失败: ${e.message || e}`));
    }
  });
}

/**
 * 清理临时视频文件（仅 Android，建议页面卸载或上传完成后调用）
 * iOS 临时文件由系统自动清理，无需手动处理
 */
export function clearTempMediaFiles() {
  if (getAppPlatform() !== 'android') return;
  try {
    const main = plus.android.runtimeMainActivity();
    const cacheDir = plus.android.invoke(main, 'getExternalCacheDir');
    const File = plus.android.importClass('java.io.File');
    const files = cacheDir.listFiles();
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const name = f.getName();
      if (name && name.startsWith('temp_video_')) {
        f.delete();
      }
    }
  } catch (e) {
    console.warn('[appFileHelper] 清理临时文件失败:', e);
  }
}
