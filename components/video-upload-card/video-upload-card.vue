<template>
  <view class="video-upload-card">
    <!-- start2 -->
    <!-- ===== 正常模式（previewMode 关闭时渲染原有逻辑） ===== -->

    <!-- 1. 来源选择区域 -->
    <view class="flex gap-x-18 mb-20">
      <view
        class="src-card"
        :class="{
          'src-card--active': selectedSrc === 'local',
          'src-card--disabled': !isSourceSelectable,
        }"
        @click="handleSelectSrc('local')"
      >
        <image
          src="/static/images/home/local-files.png"
          mode="aspectFit"
          class="size-40 flex-shrink-0 mr-5"
        />
        <view class="flex flex-col gap-10">
          <text class="src-card__title">Local Files</text>
          <text class="src-card__desc">From gallery / files</text>
        </view>
      </view>
      <view
        class="src-card"
        :class="{
          'src-card--active': selectedSrc === 'cam',
          'src-card--disabled': !isSourceSelectable,
        }"
        @click="handleSelectSrc('cam')"
      >
        <image
          src="/static/images/home/source-camera.png"
          mode="aspectFit"
          class="size-40 flex-shrink-0 mr-5"
        />
        <view class="flex flex-col gap-6">
          <text class="src-card__title">Camera Recording</text>
          <text class="src-card__desc">Use camera</text>
        </view>
      </view>
    </view>

    <!-- 2. 上传状态区域 -->
    <view v-if="selectedSrc" class="mb-16">
      <!-- 2a. uploading -->
      <view
        v-if="stage === 'uploading'"
        class="bg-white rounded-28 px-28 py-24 shadow-[0_4rpx_16rpx_rgba(8,145,178,0.06)] border-2 border-[#bae6fd]"
      >
        <view class="flex items-center gap-20 mb-20">
          <view
            class="size-80 rounded-18 flex items-center justify-center flex-shrink-0 overflow-hidden"
          >
            <!-- <cu-img className="size-32" :src="uploadCardIcon"></cu-img> -->
            <image
              src="/static/images/home/upload-uploading.png"
              mode="scaleToFill"
              class="w100 h100"
            />
          </view>
          <view class="flex-1 min-w-0">
            <text class="block text-24 font-[600] text-font truncate">{{
              statusText
            }}</text>
            <text class="text-22 text-text-muted">{{ statusDetail }}</text>
          </view>
          <view class="flex items-center gap-12">
            <view
              class="size-64 flex items-center justify-center b-1 b-solid b-[#0891b2] rounded-20"
              @tap.stop="handleTogglePause"
            >
              <image
                src="/static/images/home/stop.png"
                mode="aspectFit"
                class="size-28"
              />
            </view>
            <!-- <view
                class="size-64 flex items-center justify-center b-1 b-solid b-[#0891b2] rounded-10"
                @tap="handleTerminate"
              >
                <image
                  src="/static/images/home/cyclical.png"
                  mode="aspectFit"
                  class="size-28"
                />
              </view> -->
          </view>
        </view>
        <view class="w-full h-16 bg-[#e0f7fa] rounded-10 overflow-hidden">
          <view
            class="h-full rounded-10 transition-[width] duration-300 bg-[#0891b2]"
            :style="{ width: progress + '%' }"
          />
        </view>
      </view>

      <!-- 2b. paused -->
      <view
        v-else-if="stage === 'paused'"
        class="bg-white rounded-28 px-28 py-24 shadow-[0_4rpx_16rpx_rgba(8,145,178,0.06)] border-2 border-[#0891b2]"
      >
        <view class="flex items-center gap-20 mb-20">
          <view
            class="size-80 rounded-18 flex items-center justify-center flex-shrink-0 overflow-hidden"
          >
            <image
              src="/static/images/home/upload-uploading.png"
              mode="scaleToFill"
              class="w100 h100"
            />
          </view>
          <view class="flex-1 min-w-0">
            <text class="block text-24 font-[600] text-font truncate">{{
              statusText
            }}</text>
            <text class="text-22 text-text-muted">{{ statusDetail }}</text>
          </view>
          <view class="flex items-center gap-12">
            <view
              class="size-64 flex items-center justify-center b-1 b-solid b-[#0891b2] rounded-20"
              @tap.stop="handleTogglePause"
            >
              <image
                src="/static/images/home/open.png"
                mode="aspectFit"
                class="size-28"
              />
            </view>
            <!-- <view
                class="size-64 flex items-center justify-center b-1 b-solid b-[#0891b2] rounded-10"
                @tap="handleTerminate"
              >
                <image
                  src="/static/images/home/cyclical.png"
                  mode="aspectFit"
                  class="size-28"
                />
              </view> -->
          </view>
        </view>
        <view class="w-full h-16 bg-[#e0f7fa] rounded-10 overflow-hidden">
          <view
            class="h-full rounded-10 transition-[width] duration-300 bg-[#0891b2]"
            :style="{ width: progress + '%' }"
          />
        </view>
      </view>

      <!-- border-[#bbf7d0] -->
      <!-- 2c. success -->
      <view
        v-else-if="stage === 'success'"
        class="success-border-box flex items-center gap-20 bg-[#f0fdf4] rounded-28 px-28 py-24"
      >
        <view
          class="size-80 rounded-20 bg-[#059669] flex items-center justify-center flex-shrink-0 overflow-hidden"
        >
          <!-- <cu-img className="size-40" :src="uploadCardIcon"></cu-img> -->
          <image
            src="/static/images/home/upload-finish.png"
            mode="scaleToFill"
            class="size-40"
          />
        </view>
        <view class="flex-1 min-w-0">
          <text class="block text-26 font-[600] text-font mb-4 truncate">{{
            fileName
          }}</text>
          <text class="text-22 text-text-muted">{{ fileSizeDisplay }}</text>
          <view class="flex items-center gap-8 mt-6">
            <!-- <cu-img className="size-22" :src="checkMarkIcon"></cu-img> -->
            <image
              src="/static/images/home/right.png"
              mode="scaleToFill"
              class="size-20"
            />
            <text class="text-success text-22 font-[500]"
              >Format validated</text
            >
          </view>
        </view>
      </view>

      <!-- 2d. terminated -->
      <view
        v-else-if="stage === 'terminated'"
        class="flex flex-col items-center gap-16 bg-[#fef2f2] border-2 border-[#fecaca] rounded-28 px-28 py-32"
      >
        <text class="text-26 font-[600] text-[#dc2626]">Upload Terminated</text>
        <text class="text-22 text-[#94a3b8] text-center">
          Please select a video again to restart upload.
        </text>
      </view>

      <!-- 2e. failed（保持 uploading/paused 布局，标题变红 + 重试按钮） -->
      <view
        v-else-if="stage === 'failed'"
        class="bg-white rounded-28 px-28 py-24 shadow-[0_4rpx_16rpx_rgba(220,38,38,0.06)] border-2 border-[#fecaca]"
      >
        <view class="flex items-center gap-20 mb-20">
          <view
            class="size-72 rounded-18 flex items-center justify-center flex-shrink-0 overflow-hidden bg-[#fef2f2]"
          >
            <image
              src="/static/images/home/upload-uploading.png"
              mode="scaleToFill"
              class="w100 h100"
            />
          </view>
          <view class="flex-1 min-w-0">
            <!-- 失败态只展示英文红色文案，不露出接口/日志细节 -->
            <text class="block text-24 font-[600] text-[#dc2626] truncate">Upload failed</text>
            <text class="block text-22 text-text-muted">{{ statusDetail }}</text>
          </view>
          <view class="flex items-center gap-12">
            <!-- 重试按钮（仅失败时显示） -->
            <view
              class="size-64 flex items-center justify-center b-1 b-solid b-[#0891b2] rounded-20"
              @tap="handleRetryUpload"
            >
              <image
                src="/static/images/home/cyclical.png"
                mode="aspectFit"
                class="size-28"
              />
            </view>
          </view>
        </view>
        <!-- 进度条保留当前进度 -->
        <view class="w-full h-16 bg-[#e0f7fa] rounded-10 overflow-hidden">
          <view
            class="h-full rounded-10 transition-[width] duration-300 bg-[#0891b2]"
            :style="{ width: progress + '%' }"
          />
        </view>
      </view>
    </view>

    <!-- 3. 视频要求说明 -->
    <view class="bg-white rounded-20 border-2 border-[#e2e8f0] px-24 py-16">
      <view
        class="flex justify-between items-center py-6 border-b-2 border-[#f1f5f9]"
      >
        <text class="text-24 text-[#94a3b8] font-[500]">Format</text>
        <text class="text-24 text-[#0f172a] font-[600]">MP4/MOV/AVI</text>
      </view>
      <view class="flex items-center py-6">
        <view class="flex items-center gap-8 flex-1">
          <text class="text-24 text-[#94a3b8] font-[500]">Duration</text>
          <text class="text-24 text-[#0f172a] font-[600]">5s ~ 120s</text>
        </view>
        <view class="flex items-center gap-8">
          <text class="text-24 text-[#94a3b8] font-[500]">Size</text>
          <text class="text-24 text-[#0f172a] font-[600]">&lt; 500MB</text>
        </view>
      </view>
    </view>

    <!-- 4. 弹窗层 -->
    <view v-if="uiModal === 'cam'" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Camera Recording</text>
        <text class="modal-desc">
          Please position your face in the center of the frame, face the camera
          straight, and remain still for one minute.
        </text>
        <view class="modal-btn modal-btn--primary" @click="handleConfirmCamera"
          >I Understand</view
        >
        <view class="modal-btn modal-btn--cancel" @click="handleCancelCamera"
          >Cancel</view
        >
      </view>
    </view>

    <view v-if="uiModal === 'error'" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">{{ errorTitle }}</text>
        <text class="modal-desc">{{ errorMsg }}</text>
        <button class="modal-btn modal-btn--primary" @click="uiModal = null">
          OK
        </button>
      </view>
    </view>

    <view v-if="uiModal === 'disease'" class="modal-mask" @click.stop>
      <view class="modal-box">
        <text class="modal-title">Please Select Category</text>
        <text class="modal-desc">
          Please select a disease category above before uploading your video.
        </text>
        <button class="modal-btn modal-btn--primary" @click="uiModal = null">
          OK
        </button>
      </view>
    </view>

    <!-- end2 -->
  </view>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { onShow } from "@dcloudio/uni-app";
import UploadVideo, { UploadCache } from "@/common/utils/uploadVideo.js";
import { computeFileMd5 } from "@/common/utils/md5.js";
import { getAppPlatform } from "@/common/utils/appFileHelper.js";
import {
  copyFileIos,
  fileSizeIos,
  isIosNativeFileAvailable,
} from "@/common/utils/iosNativeFile.js";
import { getCurrentNetworkType, isMobileNetwork, isWifiNetwork } from "@/common/utils/networkUploadConfig.js";

const props = defineProps({
  diseaseCode: { type: String, default: "" },
});

const emit = defineEmits([
  "select-src",
  "video-selected",
  "state-change",
  "progress",
  "success",
  "error",
]);

/* ==================== 开发预览开关 ==================== */
const previewMode = ref(false);

/* ==================== 常量 ==================== */
const ALLOWED_FORMATS = ["mp4", "mov", "avi"];
const MAX_DURATION = 120;
const MAX_SIZE = 500 * 1024 * 1024;
const uploadCardIcon = "/static/images/home/file-icon.png";
const checkMarkIcon = "/static/images/home/uploadefinish.png";

const STAGES = Object.freeze({
  IDLE: "idle",
  UPLOADING: "uploading",
  PAUSED: "paused",
  SUCCESS: "success",
  FAILED: "failed",
  TERMINATED: "terminated",
});

/* ==================== 核心状态 ==================== */
const stage = ref(STAGES.IDLE);
const uiModal = ref(null);
const selectedSrc = ref("");
/** 记住切换来源前的选中状态，用于取消时恢复 */
let previousSelectedSrc = "";
/** 标记上传成功后是否已去过分析页，用于回来后重置为初始状态 */
let successConsumed = false;

/* ==================== 文件信息 ==================== */
const fileName = ref("");
const fileSizeDisplay = ref("");
const videoFormat = ref("");
const videoDuration = ref(0);
const videoSizeMB = ref("0.0");
const currentFilePath = ref("");
/** 缓存当前文件的 MD5 值，重试时复用 */
const cachedFileMd5 = ref("");

/* ==================== 上传运行时数据 ==================== */
const progress = ref(0);
const uploadId = ref("");
const uploadResult = ref(null);
const failedReason = ref("");
const errorTitle = ref("");
const errorMsg = ref("");

let uploader = null;

/* ==================== Computed ==================== */
const isActive = computed(
  () => stage.value === STAGES.UPLOADING || stage.value === STAGES.PAUSED,
);

const isSourceSelectable = computed(() => stage.value !== STAGES.UPLOADING);

const statusText = computed(() => {
  switch (stage.value) {
    case STAGES.UPLOADING:
      return "Uploading...";
    case STAGES.PAUSED:
      return "Upload paused";
    case STAGES.SUCCESS:
      return "Upload completed";
    case STAGES.FAILED:
      return "Upload failed";
    case STAGES.TERMINATED:
      return "Upload terminated";
    default:
      return "";
  }
});

const statusDetail = computed(() => {
  const base = `${fileSizeDisplay.value} · ${progress.value}%`;
  if (stage.value === STAGES.PAUSED) return `${base} (Paused)`;
  /* 失败态：副文案只保留体积/进度，不上屏 failReason */
  return base;
});

// ==================== 对外方法 ====================

async function reset() {
  /* 重置防抖状态 */
  resetDebounceState();
  await destroyUploader();
  stage.value = STAGES.IDLE;
  uiModal.value = null;
  selectedSrc.value = "";
  successConsumed = false;
  _resetFileInfo();
  _ResetRuntime();
  /* 重置时清除残留的上传缓存 */
  _clearAllUploadCache();
}

function canAnalyze() {
  return stage.value === STAGES.SUCCESS;
}

/** 获取当前上传阶段（供父组件判断是否允许切换疾病分类） */
function getStage() {
  return stage.value;
}

function getUploadResult() {
  return uploadResult.value;
}

function getUploadId() {
  return uploadId.value;
}

function getFilePath() {
  return currentFilePath.value || uploadResult.value?.filePath || "";
}

/** 标记成功结果已被消费（去分析页），回来后自动重置为初始状态 */
function markSuccessConsumed() {
  successConsumed = true;
}

defineExpose({
  reset,
  canAnalyze,
  getStage,
  getUploadResult,
  getUploadId,
  getFilePath,
  markSuccessConsumed,
});

// ==================== 内部方法 ====================

function setStage(newStage) {
  const oldStage = stage.value;
  stage.value = newStage;
  emit("state-change", newStage);
  console.log(`[video-upload-card] stage: ${oldStage} → ${newStage}`);
}

function _resetFileInfo() {
  fileName.value = "";
  fileSizeDisplay.value = "";
  videoFormat.value = "";
  videoDuration.value = 0;
  videoSizeMB.value = "0.0";
  currentFilePath.value = "";
  cachedFileMd5.value = "";
}

function _ResetRuntime() {
  progress.value = 0;
  uploadId.value = "";
  uploadResult.value = null;
  failedReason.value = "";
}

// ==================== 用户交互 ====================

function handleSelectSrc(src) {
    if (!isSourceSelectable.value) {
      uni.showToast({
        title: "Please wait for the current upload to complete",
        icon: "none",
      });
      return;
    }
    if (!props.diseaseCode) {
      uiModal.value = "disease";
      return;
    }
    emit("select-src", src);
    /* 记住当前选中的来源，如果选择/录制失败则恢复 */
    previousSelectedSrc = selectedSrc.value;
    selectedSrc.value = src;
    if (src === "cam") {
      uiModal.value = "cam";
      return;
    }
    if (src === "local") {
      pickLocalVideo();
    }
  }

function pickLocalVideo() {
    /* App 端使用 uni.chooseMedia（系统会提供「相册/文件管理器」入口，体验更接近本地文件选择） */
    if (typeof plus !== "undefined" && typeof uni.chooseMedia === "function") {
      uni.chooseMedia({
        count: 1,
        mediaType: ["video"],
        sourceType: ["album"],
        maxDuration: MAX_DURATION,
        success(res) {
          const file = res.tempFiles?.[0] || {};
          /* [iOS-Verify-1] chooseMedia.size 单位争议：与后续 statSync 对照 */
          console.log("[iOS-Verify-1] chooseMedia tempFile:", {
            tempFilePath: file.tempFilePath || "",
            size: file.size,
            sizeType: typeof file.size,
            duration: file.duration,
            tip: "稍后对比 [iOS-Verify-1] statSync.size；若差约 1024 倍则 chooseMedia 疑似 KB",
          });
          handleVideoSelected(
            {
              tempFilePath: file.tempFilePath || "",
              name: file.name || "",
              size: file.size || 0,
              duration: file.duration || 0,
              width: file.width || 0,
              height: file.height || 0,
            },
            "local",
          );
        },
        fail(err) {
          /* 选择失败/取消时恢复原来的来源选中状态 */
          selectedSrc.value = previousSelectedSrc;
          if (err.errMsg && !err.errMsg.includes("cancel")) {
            uni.showToast({ title: "Failed to pick video", icon: "none" });
          }
        },
      });
      return;
    }

    /* 小程序 / H5 端继续使用 uni.chooseVideo */
    uni.chooseVideo({
      sourceType: ["album"],
      maxDuration: MAX_DURATION,
      success(res) {
        handleVideoSelected(res, "local");
      },
      fail(err) {
        /* 选择失败/取消时恢复原来的来源选中状态 */
        selectedSrc.value = previousSelectedSrc;
        if (err.errMsg && !err.errMsg.includes("cancel")) {
          uni.showToast({ title: "Failed to pick video", icon: "none" });
        }
      },
    });
  }

function handleConfirmCamera() {
    uiModal.value = null;
    uni.chooseVideo({
      sourceType: ["camera"],
      maxDuration: MAX_DURATION,
      camera: "front",
      /* 默认 true 会二次压缩导致发糊；自拍保留相机原画质 */
      compressed: false,
      success(res) {
        handleVideoSelected(res, "cam");
      },
      fail(err) {
        /* 录制失败/取消时恢复原来的来源选中状态 */
        selectedSrc.value = previousSelectedSrc;
        if (err.errMsg && !err.errMsg.includes("cancel")) {
          uni.showToast({ title: "Failed to record video", icon: "none" });
        }
      },
    });
  }

  /** 取消相机录制（点击弹窗 Cancel 按钮）*/
  function handleCancelCamera() {
    uiModal.value = null;
    /* 恢复之前的选中状态 */
    selectedSrc.value = previousSelectedSrc;
  }

function showError(title, message) {
  errorTitle.value = title;
  errorMsg.value = message;
  uiModal.value = "error";
}

// ==================== 核心流程 ====================

async function handleVideoSelected(res, sourceType) {
  let path = res.tempFilePath || res.filePath || "";
  let rawName = res.name || getFileNameFromPath(path);
  let suffix = getFileSuffix(rawName || path);
  /* 录制视频时部分平台 res.size 为 0，需通过 statSync 兜底获取文件大小 */
  let fileSize = res.size || 0;

  /* App 端：统一处理特殊路径（content:// URI、_doc/ 虚拟路径等） */
  const isAppSpecialPath =
    path &&
    (path.startsWith("content://") ||
      path.startsWith("_doc/") ||
      path.startsWith("_www/") ||
      path.startsWith("_downloads/") ||
      path.startsWith("_doc") ||
      path.startsWith("_www") ||
      path.startsWith("_downloads"));
  if (isAppSpecialPath && typeof plus !== "undefined") {
    uni.showLoading({ title: "Loading video...", mask: true });
    try {
      const { normalizeAppFilePath } =
        await import("@/common/utils/appFileHelper.js");
      const localPath = await normalizeAppFilePath(path);
      if (localPath && localPath !== path) {
        console.log("[video-upload-card] 路径已转换:", path, "→", localPath);
        path = localPath;
        /* 路径转换后重新提取文件名和后缀（content:// URI 原始路径可能无后缀） */
        rawName = res.name || getFileNameFromPath(localPath);
        suffix = getFileSuffix(rawName || localPath);
      }
    } catch (e) {
      uni.hideLoading();
      console.error("[video-upload-card] normalizeAppFilePath failed:", e);
      showError("File Error", "Failed to load video file. Please try again.");
      return;
    }
    uni.hideLoading();
  }

  /* iOS：将临时文件复制到 USER_DATA_PATH 防止系统回收
   * iOS 临时文件随时可能被系统清理，上传大文件（100MB = 50 个分片）期间
   * 如果 App 切到后台，temp 文件可能被清除导致后续分片读取失败 */
  const platform = getAppPlatform();
  if (platform === "ios" && path) {
    const savedPath = await copyToUserDataPath(path, suffix || "mp4");
    if (savedPath) {
      console.log(
        "[video-upload-card] iOS 文件已持久化:",
        path,
        "→",
        savedPath,
      );
      path = savedPath;
      /* 路径变更后重新提取文件名 */
      rawName = res.name || getFileNameFromPath(savedPath);
      suffix = getFileSuffix(rawName || savedPath);
    }
  }

  /* App 端：获取真实文件大小（res.size 可能不准确或为小数） */
  if (platform === "android" && path) {
    /* Android：用 Java File.length() 获取真实文件大小 */
    try {
      const File = plus.android.importClass("java.io.File");
      const f = new File(path);
      if (f.exists()) {
        fileSize = Math.floor(f.length());
        console.log("[video-upload-card] Android Java 获取文件大小:", fileSize);
      }
    } catch (e) {
      console.warn("[video-upload-card] Java 获取文件大小失败:", e);
    }
  } else if (platform === "ios" && path) {
    /* iOS：优先 UTS nativeFileSize（覆盖可能为 KB 的 picker size），再 FSM */
    try {
      if (isIosNativeFileAvailable()) {
        const nativeSize = await fileSizeIos(path);
        if (nativeSize > 0) {
          fileSize = nativeSize;
          console.log("[video-upload-card] iOS UTS 获取文件大小:", fileSize);
        }
      } else if (!fileSize && typeof uni.getFileSystemManager === "function") {
        const fs = uni.getFileSystemManager();
        const stat = fs.statSync(path);
        fileSize = stat.size || 0;
        console.log("[video-upload-card] iOS FSM 获取文件大小:", fileSize);
      }
    } catch (e) {
      console.warn("[video-upload-card] iOS 获取文件大小失败:", e);
    }
  }

  /* [iOS-Verify-1] 对比 chooseMedia/chooseVideo.size 与原生/FSM size */
  if (platform === "ios" && path) {
    try {
      const pickerSize = Number(res.size || 0);
      let statSize = 0;
      let sizeSource = "none";
      if (isIosNativeFileAvailable()) {
        statSize = await fileSizeIos(path);
        sizeSource = "uts";
      } else if (typeof uni.getFileSystemManager === "function") {
        statSize = Number(uni.getFileSystemManager().statSync(path).size || 0);
        sizeSource = "fsm";
      }
      if (statSize > 0) {
        const ratio =
          pickerSize > 0 ? (statSize / pickerSize).toFixed(3) : "n/a";
        console.log("[iOS-Verify-1] size compare:", {
          pickerSize,
          statSize,
          sizeSource,
          ratioStatOverPicker: ratio,
          usedAsFileSize: fileSize || statSize,
          path,
          tip:
            ratio !== "n/a" && Math.abs(Number(ratio) - 1024) < 5
              ? "疑似 picker 为 KB、stat 为字节"
              : ratio !== "n/a" && Math.abs(Number(ratio) - 1) < 0.05
                ? "二者接近，多半同为字节"
                : "需人工判断",
        });
        if (!fileSize) fileSize = statSize;
      } else {
        console.warn("[iOS-Verify-1] size compare skipped: no statSize", {
          sizeSource,
          path,
        });
      }
    } catch (e) {
      console.warn("[iOS-Verify-1] size compare failed:", e);
    }
  }

  /* 录制视频默认 mp4 格式（chooseVideo 相机返回的路径可能无后缀） */
  if (!suffix && sourceType === "cam") {
    suffix = "mp4";
  }
  /* content:// URI 复制后的临时文件固定 .mp4 后缀，若仍无后缀则默认 mp4 */
  if (!suffix) {
    suffix = "mp4";
  }

  if (!fileSize && path) {
    try {
      if (typeof uni.getFileSystemManager === "function") {
        const fs = uni.getFileSystemManager();
        const stat = fs.statSync(path);
        fileSize = stat.size || 0;
      }
    } catch (e) {
      console.warn("[video-upload-card] statSync failed:", e);
    }
  }
  const sizeMB = fileSize ? (fileSize / 1024 / 1024).toFixed(1) : "0.0";
  const duration = res.duration ? Math.round(res.duration) : 0;

  /* 计算文件真实 MD5（超时/失败均在 finally 关 loading，避免一直转圈） */
  uni.showLoading({ title: "Computing checksum...", mask: true });
  let fileMd5 = "";
  try {
    fileMd5 = await computeFileMd5(path, fileSize);
  } catch (e) {
    console.error("[video-upload-card] computeFileMd5 failed:", e);
    showError(
      "MD5 Error",
      "Failed to compute file checksum. Please try again.",
    );
    return;
  } finally {
    uni.hideLoading();
  }

  if (!ALLOWED_FORMATS.includes(suffix)) {
    showError(
      "Unsupported Format",
      "Only MP4, MOV and AVI files are supported.",
    );
    return;
  }
  if (duration > MAX_DURATION) {
    showError(
      "Video Too Long",
      `The video is ${duration}s, exceeding the ${MAX_DURATION}s limit.`,
    );
    return;
  }
  if (fileSize && fileSize > MAX_SIZE) {
    showError(
      "File Too Large",
      `The file is ${sizeMB}MB, exceeding the 500MB limit.`,
    );
    return;
  }

  await destroyUploader();

  /* 【网络检测】选视频后、上传前检测当前网络类型
   * 流量环境下弹窗提示用户，确认后再上传 */
  const networkType = await getCurrentNetworkType();
  console.log(`[video-upload-card] 当前网络: ${networkType}`);

  if (isMobileNetwork(networkType)) {
    /* 流量环境：弹窗确认 */
    const confirmed = await new Promise((resolve) => {
      uni.showModal({
        title: "Mobile Data",
        content: `You are using mobile data (${networkType.toUpperCase()}). Uploading this video (~${sizeMB}MB) may consume significant data. Continue?`,
        confirmText: "Upload",
        cancelText: "Cancel",
        success: (res) => resolve(res.confirm),
        fail: () => resolve(false),
      });
    });

    if (!confirmed) {
      /* 用户取消，恢复状态 */
      selectedSrc.value = previousSelectedSrc;
      setStage(STAGES.IDLE);
      return;
    }
  } else if (networkType === "none") {
    showError("No Network", "Please check your network connection and try again.");
    return;
  }
  /* WiFi 或 unknown：直接上传，不弹窗 */

  /* 新选视频，重置重试计数 */
  retryCount = 0;

  currentFilePath.value = path;
  cachedFileMd5.value = fileMd5;
  selectedSrc.value = sourceType || "local";
  fileName.value = rawName || `video_${Date.now()}.${suffix || "mp4"}`;
  videoFormat.value = suffix.toUpperCase();
  videoDuration.value = duration;
  videoSizeMB.value = sizeMB;
  fileSizeDisplay.value = `${sizeMB} MB · ${videoFormat.value}`;

  _ResetRuntime();
  setStage(STAGES.IDLE);

  createUploader({
    filePath: path,
    fileName: fileName.value,
    fileMd5,
    totalSize: fileSize,
    duration,
    format: suffix,
    uploadType: sourceType === "cam" ? 1 : 0,
    resolution: res.width && res.height ? `${res.width}x${res.height}` : "",
    diseaseCode: props.diseaseCode,
    forceNew: true,  // 🔑 新选视频：强制新建，不使用断点续传
  });

  try {
    await uploader.start();
  } catch (error) {
    console.error("[video-upload-card] start failed:", error);
  }
}

function createUploader(options) {
  uploader = new UploadVideo({
    ...options,
    onStateChange(state) {
      if (state === "uploading" || state === "pausing" || state === "resuming") {
        /* resuming 也映射到 UPLOADING：让暂停按钮显示，用户可以点击取消恢复 */
        setStage(STAGES.UPLOADING);
      } else if (state === "paused") {
        setStage(STAGES.PAUSED);
      } else if (state === "completed") {
        setStage(STAGES.SUCCESS);
      } else if (state === "error") {
        setStage(STAGES.FAILED);
      }
    },
    onProgress(payload) {
      uploadId.value = payload.uploadId || uploadId.value;
      /* 单调进度：分片重试/软进度回收时条不回退（新任务/reset 会清零） */
      const next = Number(payload.progress || 0);
      if (payload.finished) {
        progress.value = 100;
      } else {
        progress.value = Math.max(progress.value, next);
      }
      emit("progress", { ...payload, progress: progress.value });
      if (payload.finished) {
        setStage(STAGES.SUCCESS);
      }
    },
    onSuccess(result) {
      uploadResult.value = result;
      progress.value = 100;
      setStage(STAGES.SUCCESS);
      emit("success", result);
    },
    onError(error) {
      console.error("[video-upload-card] upload error:", error);
      /* 不对客户弹 toast/模态展示技术错误，卡片红色 Upload failed 即可 */
      failedReason.value = "Upload failed";
      setStage(STAGES.FAILED);
      emit("error", error);
    },
    /** 网络波动：与普通失败一致，不弹窗、不展示底层消息 */
    onNetworkWarning(info) {
      console.warn("[video-upload-card] network warning:", info);
      failedReason.value = "Upload failed";
      setStage(STAGES.FAILED);
      if (uploader) {
        uploader.resetNetworkWarning();
      }
      emit("error", { msg: info.message, isNetworkWarning: true, canRetry: info.canRetry });
    },
  });

  uploader.enableAppResumeRecovery();
}

/**
 * 最终动作延迟时间（毫秒）
 * UI 立即响应后，等待此时间再执行 resume 等最终动作
 */
const FINAL_ACTION_DELAY_MS = 500;

/** 连点节流：两次有效切换最小间隔（毫秒） */
const TOGGLE_THROTTLE_MS = 300;

/** 防抖 Timer ID */
let debounceTimerId = null;

/** 上次有效点击时间戳 */
let lastToggleAt = 0;

/** 当前正在等待的 pause Promise（防止重复 pause） */
let pendingPausePromise = null;
/** 当前正在等待的 resume Promise（防止重复 resume） */
let pendingResumePromise = null;

/** 是否已调用过暂停接口（用于判断是否需要重复调用） */
let hasCalledPause = false;

/** 最终要执行的 UI 状态 */
let finalStage = null;

/** 是否正在执行最终动作（防止并发） */
let isExecutingFinalAction = false;

/**
 * 处理暂停/继续按钮点击
 *
 * 【核心原则】UI 必须立即响应用户操作！
 *
 * 流程：
 * 1. 连点节流（300ms）
 * 2. UI 立即切换显示状态
 * 3. 切到「暂停」→ 立刻 pause()（仅 abort，不冻 UI）
 * 4. 500ms 后执行最终动作（确认 pause / 调用 resume）
 */
function handleTogglePause() {
  if (!uploader) {
    console.log('[video-upload-card] handleTogglePause: uploader 为空，跳过');
    return;
  }
  
  if (stage.value === STAGES.SUCCESS || stage.value === STAGES.FAILED || stage.value === STAGES.TERMINATED) {
    console.log(`[video-upload-card] handleTogglePause: stage=${stage.value}，已完成/失败/终止，跳过`);
    return;
  }

  const now = Date.now();
  if (now - lastToggleAt < TOGGLE_THROTTLE_MS) {
    console.log('[video-upload-card] handleTogglePause: 连点节流，忽略');
    return;
  }
  lastToggleAt = now;

  const beforeClick = stage.value;

  /* ========== Step 1: UI 立即响应 ========== */
  let newStage;
  if (stage.value === STAGES.PAUSED) {
    newStage = STAGES.UPLOADING;
  } else {
    newStage = STAGES.PAUSED;
  }
  setStage(newStage);
  finalStage = newStage;

  console.log(`[video-upload-card] handleTogglePause: UI 立即切换 ${beforeClick} → ${newStage}`);

  /* ========== Step 2: 切到暂停时立刻 abort（后台异步） ========== */
  if (newStage === STAGES.PAUSED) {
    console.log('[video-upload-card] handleTogglePause: 立即调用 pause()（后台执行）');
    pendingPausePromise = uploader.pause().then(() => {
      console.log('[video-upload-card] pause() 完成');
    }).catch((err) => {
      console.error('[video-upload-card] pause() 失败:', err);
    });
    hasCalledPause = true;
  }

  /* ========== Step 3: 防抖后执行最终动作 ========== */
  if (debounceTimerId) {
    clearTimeout(debounceTimerId);
  }

  debounceTimerId = setTimeout(() => {
    executeFinalAction();
  }, FINAL_ACTION_DELAY_MS);
}

/**
 * 执行最终动作（防抖后调用）
 * 根据最终 UI 状态决定是否需要调用接口
 */
async function executeFinalAction() {
  /* 防止并发执行：如果正在执行，直接返回 */
  if (isExecutingFinalAction) {
    console.log('[video-upload-card] executeFinalAction: 已有执行中，跳过');
    return;
  }
  isExecutingFinalAction = true;

  const targetStage = finalStage;
  debounceTimerId = null;
  finalStage = null;

  console.log(`[video-upload-card] executeFinalAction: 最终状态=${targetStage}, hasCalledPause=${hasCalledPause}, pendingPausePromise=${!!pendingPausePromise}`);

  try {
    if (targetStage === STAGES.PAUSED) {
      if (hasCalledPause) {
        console.log('[video-upload-card] executeFinalAction: 已调用过暂停，无需重复调用');
        if (pendingPausePromise) {
          await pendingPausePromise;
          pendingPausePromise = null;
        }
      } else {
        console.log('[video-upload-card] executeFinalAction: 调用 pause');
        pendingPausePromise = uploader.pause();
        await pendingPausePromise;
        pendingPausePromise = null;
      }
    } else if (targetStage === STAGES.UPLOADING) {
      console.log('[video-upload-card] executeFinalAction: 调用 resume');
      
      if (pendingPausePromise) {
        console.log('[video-upload-card] executeFinalAction: 等待暂停接口完成...');
        await pendingPausePromise;
        pendingPausePromise = null;
        console.log('[video-upload-card] executeFinalAction: 暂停接口完成，开始恢复');
      }
      
      if (pendingResumePromise) {
        console.log('[video-upload-card] executeFinalAction: 已有恢复操作在进行，等待完成...');
        await pendingResumePromise;
        return;
      }
      /* 不 await resume：后台跑，避免卡住后续暂停 */
      pendingResumePromise = uploader.resume().then(() => {
        console.log('[video-upload-card] resume 完成');
        pendingResumePromise = null;
      }).catch((err) => {
        console.error('[video-upload-card] resume failed:', err);
        pendingResumePromise = null;
      });
    }
  } catch (error) {
    console.error('[video-upload-card] executeFinalAction failed:', error);
  } finally {
    console.log('[video-upload-card] executeFinalAction: finally 块执行，重置状态');
    hasCalledPause = false;
    pendingPausePromise = null;
    /* 不在此处清空 pendingResumePromise：fire-and-forget 的 resume 仍在跑 */
    isExecutingFinalAction = false;
  }
}

/** 重置防抖状态（用于组件重置时清理） */
function resetDebounceState() {
  if (debounceTimerId) {
    clearTimeout(debounceTimerId);
  }
  debounceTimerId = null;
  lastToggleAt = 0;
  finalStage = null;
  hasCalledPause = false;
  pendingPausePromise = null;
  pendingResumePromise = null;
  isExecutingFinalAction = false;
}

async function handleTerminate() {
  setStage(STAGES.TERMINATED);
  /* 终止上传时清除缓存，避免残留 */
  _clearAllUploadCache();
  await destroyUploader();
}

/** 重试次数限制，超过后回到初始状态 */
let retryCount = 0;
const MAX_RETRY = 3;

async function handleRetryUpload() {
  if (!currentFilePath.value || !fileName.value) return;

  /* 先保存 uploadId，禁止被 _ResetRuntime 清掉 */
  const retryUploadId = uploadId.value;
  if (!retryUploadId) {
    /* 无 uploadId：回到初始态，由用户重新选视频（不弹 toast） */
    reset();
    return;
  }
  if (retryCount >= MAX_RETRY) {
    reset();
    return;
  }
  retryCount += 1;

  /* 销毁旧实例，保留本地文件信息与 uploadId */
  await destroyUploader();
  progress.value = 0;
  failedReason.value = "";
  uploadResult.value = null;
  uploadId.value = retryUploadId;
  setStage(STAGES.UPLOADING);

  createUploader({
    filePath: currentFilePath.value,
    fileName: fileName.value,
    fileMd5: cachedFileMd5.value,
    totalSize: 0,
    duration: videoDuration.value,
    format: videoFormat.value.toLowerCase(),
    uploadType: selectedSrc.value === "cam" ? 1 : 0,
    resolution: "",
    diseaseCode: props.diseaseCode,
    uploadId: retryUploadId,
  });

  try {
    await uploader.restart();
  } catch (error) {
    console.error("[video-upload-card] retry upload failed:", error);
  }
}

async function destroyUploader() {
  if (!uploader) return;
  /* destroy 是异步的，必须等待底层连接清理完毕才能创建新 uploader，
   * 否则旧任务的 Android 原生 HTTP 连接还在排空，新任务又启动，会导致闪退 */
  try {
    await uploader.destroy();
  } catch (e) {
    console.warn("[video-upload-card] destroyUploader error:", e);
  }
  uploader = null;
}

// ==================== 工具函数 ====================

function getFileSuffix(name = "") {
  const parts = String(name).split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

function getFileNameFromPath(path = "") {
  const segments = String(path).split("/");
  return segments[segments.length - 1] || "";
}

/**
 * iOS 临时文件持久化：将 tempFilePath 复制到私有目录防止系统回收
 * 优先 UTS nativeCopyFile（Documents）；FSM 不可用时不再静默用 temp
 * @param {string} tempPath - 临时文件路径
 * @param {string} suffix - 文件后缀（如 'mp4'）
 * @returns {Promise<string|null>} 持久化后的文件路径，失败返回 null
 */
async function copyToUserDataPath(tempPath, suffix) {
  const hasFsm = typeof uni.getFileSystemManager === "function";
  const hasUts = isIosNativeFileAvailable();
  console.log("[iOS-Verify-2] getFileSystemManager:", {
    hasFsm,
    typeofFsm: typeof uni.getFileSystemManager,
    hasUts,
    tempPath,
  });

  /* 优先 UTS：真机已确认 FSM 不可用 */
  if (hasUts) {
    try {
      const destFileName = `video_${Date.now()}.${suffix || "mp4"}`;
      const savedPath = await copyFileIos(tempPath, destFileName);
      console.log("[iOS-Verify-2] nativeCopy OK:", {
        from: tempPath,
        to: savedPath,
        destFileName,
      });
      console.log("[video-upload-card] iOS UTS copyFile 成功:", savedPath);
      return savedPath;
    } catch (e) {
      console.warn("[iOS-Verify-2] nativeCopy FAIL，尝试 FSM:", e);
    }
  }

  if (!hasFsm) {
    console.warn(
      "[iOS-Verify-2] copyFile SKIP: FSM/UTS 均不可用，将继续用 temp",
    );
    return null;
  }
  try {
    const fs = uni.getFileSystemManager();
    const savedPath = `_doc/video_${Date.now()}.${suffix}`;
    fs.copyFileSync(tempPath, savedPath);
    console.log("[iOS-Verify-2] copyFileSync OK:", {
      from: tempPath,
      to: savedPath,
    });
    console.log("[video-upload-card] iOS copyFile 成功:", savedPath);
    return savedPath;
  } catch (e) {
    console.warn("[iOS-Verify-2] copyFileSync FAIL，将使用原 temp 路径:", e);
    console.warn("[video-upload-card] iOS copyFile 失败，使用原路径:", e);
    return null;
  }
}

// ==================== 恢复 & 生命周期 ====================

const CACHE_PREFIX = "video_upload_";

onMounted(() => {
  /* 冷启动时 App.vue 已清除所有上传缓存，这里无需再清理
   * 组件挂载时保持初始状态，等待用户选择新视频 */
});

/** 页面显示时（从其他页面回来）检查：如果之前成功且已被消费过，则重置为初始状态 */
onShow(() => {
  if (successConsumed && stage.value === STAGES.SUCCESS) {
    reset();
  }
});

/**
 * 恢复上传（已废弃：冷启动时 App.vue 已清除缓存）
 * 保留此函数以备将来可能的热恢复场景使用
 * @deprecated 冷启动不恢复，仅保留代码结构
 */
async function recoverUploadIfNeeded() {
  try {
    const cacheKey = _findLatestCacheKey();
    if (!cacheKey) return;
    const cached = UploadCache.read(cacheKey.replace(CACHE_PREFIX, ""));
    /* 已完成或没有缓存，保持初始状态 */
    if (!cached || cached.status === "completed") return;

    const cachedStatus = cached.status;

    /* 只恢复正在上传或暂停的任务；失败/错误等状态一律不恢复，清掉缓存 */
    if (
      cachedStatus !== "uploading" &&
      cachedStatus !== "paused" &&
      cachedStatus !== "pausing"
    ) {
      console.log(
        "[video-upload-card] skipping stale cache, status=",
        cachedStatus,
      );
      UploadCache.remove(cached.uploadId);
      return;
    }

    console.log(
      "[video-upload-card] found active upload cache, recovering...",
      cached.uploadId,
    );

    currentFilePath.value = cached.filePath || "";
    selectedSrc.value = cached.uploadType === 1 ? "cam" : "local";
    fileName.value = cached.fileName || "";
    videoFormat.value = (cached.format || "").toUpperCase();
    videoDuration.value = Number(cached.duration || 0);
    const sizeMB = cached.totalSize
      ? (cached.totalSize / 1024 / 1024).toFixed(1)
      : "0.0";
    fileSizeDisplay.value = `${sizeMB} MB · ${videoFormat.value}`;

    if (cachedStatus === "paused" || cachedStatus === "pausing") {
      setStage(STAGES.PAUSED);
      progress.value = Number(cached.uploadProgress || 0);
    } else {
      setStage(STAGES.UPLOADING);
      progress.value = Number(cached.uploadProgress || 0);
    }

    uploadId.value = cached.uploadId || "";

    createUploader({
      filePath: currentFilePath.value,
      fileName: fileName.value,
      fileMd5: cached.fileMd5 || "",
      totalSize: Number(cached.totalSize || 0),
      duration: videoDuration.value,
      format: videoFormat.value.toLowerCase(),
      uploadType: Number(cached.uploadType || 0),
      resolution: cached.resolution || "",
      diseaseCode: props.diseaseCode,
      uploadId: cached.uploadId || "",
    });

    const recovered = await uploader.recoverByUploadId(cached.uploadId);
    console.log("[video-upload-card] recover result:", recovered);
  } catch (error) {
    /* 恢复失败时回到初始状态，不要显示失败卡片 */
    console.error("[video-upload-card] recoverUploadIfNeeded failed:", error);
    reset();
  }
}

function _findLatestCacheKey() {
  try {
    const info = uni.getStorageInfoSync();
    const keys = (info.keys || []).filter((k) => k.startsWith(CACHE_PREFIX));
    if (keys.length === 0) return null;
    let latestKey = null;
    let latestTime = 0;
    keys.forEach((key) => {
      try {
        const raw = uni.getStorageSync(key);
        if (raw) {
          const data = JSON.parse(raw);
          if ((data.savedAt || 0) > latestTime) {
            latestTime = data.savedAt;
            latestKey = key;
          }
        }
      } catch (e) {
        /* skip */
      }
    });
    return latestKey;
  } catch (e) {
    return null;
  }
}

/** 清除所有上传缓存 */
function _clearAllUploadCache() {
  try {
    const info = uni.getStorageInfoSync();
    (info.keys || [])
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((key) => {
        try {
          uni.removeStorageSync(key);
        } catch (e) {
          /* ignore */
        }
      });
  } catch (e) {
    /* ignore */
  }
}

onUnmounted(() => {
  /* 上传中/暂停时不销毁，让上传在后台继续 */
  if (stage.value !== STAGES.UPLOADING && stage.value !== STAGES.PAUSED) {
    /* 生命周期钩子中无法 await，fire-and-forget 即可
     * 此时 uploader 通常已处于终态（成功/失败），无活跃连接需清理 */
    destroyUploader();
  }
});
</script>

<style scoped>
/* ===== 开发预览模式样式 ===== */
.preview-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16rpx 28rpx;
  margin-bottom: 24rpx;
  border-radius: 20rpx;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  opacity: 0.85;
}

.preview-toggle__text {
  font-size: 26rpx;
  font-weight: 600;
  color: #ffffff;
  letter-spacing: 2rpx;
}

.preview-container {
  display: flex;
  flex-direction: column;
  gap: 32rpx;
  padding: 20rpx 0;
}

.preview-section {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.preview-label {
  display: inline-block;
  font-size: 24rpx;
  font-weight: 700;
  color: #7c3aed;
  background: #f3f0ff;
  padding: 6rpx 20rpx;
  border-radius: 12rpx;
  align-self: flex-start;
  letter-spacing: 1rpx;
}

/* ===== 原有样式（保持不变） ===== */

/* success 状态卡片边框（UnoCSS 自定义 border 规则缺少 border-style: solid，在此补全） */
.success-border-box {
  border: 3rpx solid #bbf7d0;
}

.src-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 28rpx;
  border-radius: 28rpx;
  border: 3rpx solid #bae6fd;
  background-color: #ffffff;
  transition: all 0.3s;
  width: calc(50% - 9rpx);
  height: 158rpx;
}

.src-card--active {
  border-color: #0891b2;
  background-color: #ecfeff;
  box-shadow: 0 8rpx 32rpx rgba(8, 145, 178, 0.15);
}

.src-card__title {
  font-size: 26rpx;
  font-weight: 600;
  color: #0f172a;
}

.src-card__desc {
  font-size: 22rpx;
  color: #94a3b8;
}

.src-card--disabled {
  opacity: 0.5;
  pointer-events: none;
}

.modal-mask {
  position: fixed;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  padding: 40rpx;
}

.modal-box {
  width: 100%;
  background: #ffffff;
  border-radius: 32rpx;
  padding: 40rpx 32rpx;
}

.modal-title {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 20rpx;
  text-align: center;
}

.modal-desc {
  display: block;
  font-size: 26rpx;
  line-height: 1.6;
  color: #64748b;
  text-align: center;
  margin-bottom: 28rpx;
}

.modal-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  border-radius: 24rpx;
  font-size: 28rpx;
  font-weight: 600;
}

.modal-btn--primary {
  background-color: #0891b2;
  color: #ffffff;
}

.modal-btn--cancel {
  margin-top: 20rpx;
  background: #f8fafc;
  color: #0f172a;
}
</style>
