<template>
	<!-- Privacy popup: fixed full-screen overlay, background not clickable or scrollable -->
	<view v-if="visible" class="privacy-popup-wrapper">
		<!-- Mask: not clickable, background not operable -->
		<view class="privacy-mask" />

		<!-- Popup content area -->
		<view class="privacy-popup-content">
			<!-- Title -->
			<view class="popup-title">Privacy Policy & Terms of Service</view>

			<!-- Body text -->
			<view class="popup-body">
				<text class="popup-text">Welcome! Before using this app, please read carefully the </text>
				<!-- Privacy Policy link -->
				<text class="popup-link" @click="goPrivacy">Privacy Policy</text>
				<text class="popup-text"> and </text>
				<!-- Terms of Service link -->
				<text class="popup-link" @click="goService">Terms of Service</text>
				<text class="popup-text">. Clicking "Agree" means you have read and accept these terms.</text>
			</view>

			<!-- Button area -->
			<view class="popup-footer">
				<!-- Disagree button: left -->
				<button class="btn btn-disagree" @click="handleDisagree">Disagree</button>
				<!-- Agree button: right -->
				<button class="btn btn-agree" @click="handleAgree">Agree</button>
			</view>
		</view>
	</view>
</template>

<script setup>
import { ref } from 'vue'

/** Popup visibility state */
const visible = ref(false)

/** Open popup (exposed for external calls) */
function open() {
	visible.value = true
}

/** Close popup */
function close() {
	visible.value = false
}

/** Click Disagree: show confirmation dialog */
function handleDisagree() {
	uni.showModal({
		title: '',
		content: 'If you do not agree to the Privacy Policy, you will not be able to use this app. Do you want to exit?',
		confirmText: 'Exit',
		cancelText: 'Cancel',
		confirmColor: '#ef4444',
		success: (res) => {
			if (res.confirm) {
				// Confirm exit: call plus.runtime.quit() to exit the App
				// #ifdef APP-PLUS
				plus.runtime.quit()
				// #endif
				// On non-App platforms, just close the popup (should not reach here in theory)
				// #ifndef APP-PLUS
				close()
				// #endif
			}
			// Cancel: return to popup, do nothing
		},
	})
}

/** Click Agree: save agreement status and close popup */
function handleAgree() {
	// Save agreement status
	uni.setStorageSync('privacy_agreed', true)
	// Record agreement time
	uni.setStorageSync('privacy_agreed_time', Date.now())
	// Close popup
	close()
}

/** Navigate to Privacy Policy detail page */
function goPrivacy() {
	uni.navigateTo({
		url: '/pages/terms/index?type=privacy',
	})
}

/** Navigate to Terms of Service detail page */
function goService() {
	uni.navigateTo({
		url: '/pages/terms/index',
	})
}

// Expose open/close methods for parent component
defineExpose({
	open,
	close,
})
</script>

<style lang="scss" scoped>
/* Popup wrapper: fixed full-screen, prevents background scroll and click */
.privacy-popup-wrapper {
	position: fixed;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	z-index: 9999;
	display: flex;
	align-items: center;
	justify-content: center;
	/* Prevent background scrolling */
	overflow: hidden;
}

/* Mask: semi-transparent black, not clickable */
.privacy-mask {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	background-color: rgba(0, 0, 0, 0.6);
	/* Ensure not clickable */
	pointer-events: none;
}

/* Popup content card */
.privacy-popup-content {
	position: relative;
	width: 80%;
	max-width: 640rpx;
	background-color: #ffffff;
	border-radius: 24rpx;
	padding: 48rpx 40rpx;
	box-shadow: 0 8rpx 32rpx rgba(0, 0, 0, 0.15);
	z-index: 1;
}

/* Title */
.popup-title {
	font-size: 32rpx;
	font-weight: 600;
	color: #1e293b;
	text-align: center;
	margin-bottom: 32rpx;
}

/* Body area */
.popup-body {
	margin-bottom: 40rpx;
}

/* Body text */
.popup-text {
	font-size: 28rpx;
	color: #475569;
	line-height: 1.6;
}

/* Link text */
.popup-link {
	font-size: 28rpx;
	color: #0891b2;
	line-height: 1.6;
	text-decoration: underline;
}

/* Button area */
.popup-footer {
	display: flex;
	justify-content: space-between;
	gap: 24rpx;
}

/* Button base style */
.btn {
	flex: 1;
	height: 80rpx;
	border-radius: 40rpx;
	font-size: 28rpx;
	font-weight: 500;
	border: none;
	display: flex;
	align-items: center;
	justify-content: center;
}

/* Disagree button: white background, gray border */
.btn-disagree {
	background-color: #f8fafc;
	color: #64748b;
	border: 2rpx solid #e2e8f0;
}

/* Agree button: theme color background */
.btn-agree {
	background-color: #0891b2;
	color: #ffffff;
}

/* Button active state */
.btn-disagree:active {
	background-color: #f1f5f9;
}

.btn-agree:active {
	background-color: #0e7490;
}
</style>
