/**
 * AI分析任务相关接口路径
 */
export default {
  /**
   * 提交视频AI分析任务
   * @method POST
   * @param {Object} aiTaskSubmitParam - AI分析任务提交参数
   * @param {number} aiTaskSubmitParam.videoUploadId - 已上传视频的ID
   * @returns {{ success: boolean, message: string, code: number, result: AiTaskSubmitVo }}
   * @typedef {Object} AiTaskSubmitVo
   * @property {number} taskId - 任务ID
   * @property {string} taskNo - 任务编号
   * @property {number} analysisStatus - 分析状态：0待处理 1分析中 2已完成 3失败
   * @property {number} resultId - AI结果ID
   * @property {number} timestamp - 时间戳
   */
  submit: "/api/v1/aiTask/submit",

  /**
   * 查询AI分析任务结果详情
   * @method GET
   * @param {number} id - AI分析任务ID
   * @returns {{ success: boolean, message: string, code: number, result: AiTaskDetailVo }}
   * @typedef {Object} AiTaskDetailVo
   * @property {number} taskId - 任务ID
   * @property {string} taskNo - 任务编号
   * @property {number} videoUploadId - 已上传视频的ID
   * @property {number} analysisStatus - 分析状态：0待处理 1分析中 2已完成 3失败
   * @property {number} resultId - AI结果ID
   * @property {string} failReason - 失败原因
   * @property {string} submitTime - 提交时间
   * @property {string} startAnalysisTime - 开始分析时间
   * @property {string} finishAnalysisTime - 分析完成时间
   * @property {number} timestamp - 时间戳
   */
  detail: "/api/v1/aiTask/detail",
};
