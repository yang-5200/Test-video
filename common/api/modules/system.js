/**
 * 系统配置相关接口路径
 */
export default {
  /**
   * 获取服务条款
   * @method GET
   * @returns {{ success: boolean, message: string, code: number, result: ConfigFileVo }}
   * @typedef {Object} ConfigFileVo
   * @property {string} configKey - 配置键
   * @property {string} configValue - 配置内容
   * @property {string} configDesc - 配置描述
   * @property {number} timestamp - 时间戳
   */
  termsOfService: "/api/v1/config/terms-of-service",

  /**
   * 获取隐私政策
   * @method GET
   * @returns {{ success: boolean, message: string, code: number, result: ConfigFileVo }}
   * @typedef {Object} ConfigFileVo
   * @property {string} configKey - 配置键
   * @property {string} configValue - 配置内容
   * @property {string} configDesc - 配置描述
   * @property {number} timestamp - 时间戳
   */
  privacyPolicy: "/api/v1/config/privacy-policy",

  /**
   * 根据配置名称查询配置
   * @method GET
   * @param {string} [configName] - 配置名称（非必填）
   * @param {string} [configKey] - 配置键（非必填）
   * @returns {{ success: boolean, message: string, code: number, result: ConfigFileVo }}
   * @typedef {Object} ConfigFileVo
   * @property {string} configKey - 配置键
   * @property {string} configValue - 配置内容
   * @property {string} configDesc - 配置描述
   * @property {number} timestamp - 时间戳
   */
  queryByConfigName: "/api/v1/config/queryByConfigName",
};
