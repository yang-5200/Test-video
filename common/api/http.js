import axios from 'axios'
import { API_BASE_URL, LOGIN_PAGE_PATH } from '@/common/config.js'
import { toast } from '@/common/utils/util.js'
import { useUserStore } from '@/stores/user.js'

/**
 * @description uni.request 适配器，使 axios 在小程序 / App / H5 可用
 */
function uniAdapter(config) {
  return new Promise((resolve, reject) => {
    /* 拼接 URL 时去除 baseURL 尾部多余斜杠，避免双斜杠 */
    const base = (config.baseURL || '').replace(/\/+$/, '')
    const url = `${base}${config.url || ''}`
    const method = (config.method || 'GET').toUpperCase()

    uni.request({
      url,
      method,
      data: method === 'GET' ? config.params : config.data,
      header: config.headers,
      timeout: config.timeout,
      success: (res) => {
        resolve({
          data: res.data,
          status: res.statusCode,
          statusText: 'OK',
          headers: res.header,
          config,
        })
      },
      fail: (err) => {
        reject(Object.assign(new Error(err.errMsg || 'network error'), { config, err }))
      },
    })
  })
}

const service = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'content-type': 'application/json',
  },
  adapter: uniAdapter,
})

service.interceptors.request.use((config) => {
  const userStore = useUserStore()
  if (!config.headers.token) {
    config.headers.token = userStore.token || ''
  }
  return config
})

service.interceptors.response.use(
  (response) => {
    uni.hideLoading()
    const data = response.data
    const custom = response.config?.custom

    /* 后端返回 HTTP 200 但 code: 401 时，同样触发登录失效处理 */
    if (data?.code === 401 && !uni.requestLoginOutTask) {
      handleNotLogin()
      return Promise.reject(data)
    }

    /* 兼容后端两种成功码：code: 1（旧）或 code: 200（标准 HTTP 成功码）*/
    if (data?.code !== 1 && data?.code !== 200) {
      if (custom?.catch) {
        return Promise.reject(data)
      }
      return data
    }
    return data || {}
  },
  (error) => {
    uni.hideLoading()
    const response = error.response
    const data = response?.data ?? error
    const custom = error.config?.custom

    if (data?.code === 401 && !uni.requestLoginOutTask) {
      handleNotLogin()
    } else if (custom?.toast !== false && data?.msg) {
      toast(data.msg)
    }
    return Promise.reject(data || error)
  },
)

/** @description 登录失效处理 */
function handleNotLogin() {
  uni.requestLoginOutTask = true
  const userStore = useUserStore()

  toast({
    title: '登录失效 请重新登录',
    icon: 'none',
    position: 'bottom',
    duration: 1000,
  }).then(() => {
    userStore.setUserInfo({}, false)
    uni.reLaunch({ url: LOGIN_PAGE_PATH })
    uni.requestLoginOutTask = false
  })
}

/** 兼容 basics2：http.get(url, queryParams, config?) */
function get(url, params = {}, config = {}) {
  const { custom, ...rest } = config
  return service.get(url, { params, custom, ...rest })
}

function post(url, data = {}, config = {}) {
  return service.post(url, data, config)
}

/** 对外暴露与 basics2 一致的 http 对象 */
export const http = {
  get,
  post,
  put: (url, data, config) => service.put(url, data, config),
  delete: (url, config) => service.delete(url, config),
}

export default service
