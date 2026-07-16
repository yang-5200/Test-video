/** 服务主机地址，按环境修改 */
// const HOST = 'http://192.168.2.184:9101/yunpeng-api'
// const HOST = 'http://192.168.2.163:9101/yunpeng-api/'
// const HOST = 'http://10.13.76.186:9101/yunpeng-api/'
const HOST = 'https://api.cardiface.com/yunpeng-api/'
// http://192.168.2.163:9101/yunpeng-api/


/** 接口请求基础路径 */
export const API_BASE_URL = `${HOST}/`

/** 登录页路径 */
export const LOGIN_PAGE_PATH = '/pages/login/index'

/** 文件资源路径 */
export const FILE_BASE_URL = `${HOST}`

/** 文件上传接口地址 */
// export const UPLOAD_FILE_URL = `${HOST}/api/common/upload`

/** 静态资源访问路径（style-dictionary 会写入 variables.scss 的 $static-base-url） */
export const FILE_STATIC_BASE_URL = `${HOST}`

/** 应用首页路径 */
export const HOME_PAGE_PATH = '/pages/home/index'

/** App 更新检查接口地址 */
export const APP_UPDATE_URL = ''
