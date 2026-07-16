/**
 * 页面路由工具函数
 * 获取当前页面路由并进行标准化处理
 */

/**
 * 获取当前页面路由路径
 * @returns {string} 当前页面路由（如 pages/tabs/home/index）
 */
export function getCurrentPageRoute() {
	const pages = getCurrentPages();
	if (!pages.length) return '';
	return pages[pages.length - 1].route || '';
}

/**
 * 标准化路由路径：去除开头斜杠，便于对比
 * @param {string} route - 原始路由路径
 * @returns {string} 标准化后的路由路径
 */
export function normalizePageRoute(route) {
	if (!route) return '';
	return route.replace(/^\//, '');
}
