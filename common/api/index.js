import { http } from './http.js'
import urls from './urls.js'

/**
 * @description 注册全局 $http（可选），拦截器在 http.js 模块加载时已配置
 */
export default {
  install(app) {
    app.config.globalProperties.$http = http
  },
}

export { http, urls }
