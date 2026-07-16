/**
 * AI分析结果相关接口路径
 */
export default {
  /**
   * 根据分析结果编号获取报告下载链接
   * @method GET
   * @param {number} id - 分析结果ID
   * @returns {{ success: boolean, message: string, code: number, result: AiResultPdfInfoVo }}
   * @typedef {Object} AiResultPdfInfoVo
   * @property {number} id - 分析结果ID
   * @property {string} pdfDownloadUrl - PDF下载链接
   * @property {number} reportStatus - 报告状态：0生成中 1已完成 2失败
   * @property {number} timestamp - 时间戳
   */
  pdfLink: "/api/v1/aiResult/pdfLink",

/**
 * 获取当前移动端用户的历史分析结果
 * @method GET
 * @url /yunpeng-api/api/v1/aiResult/history
 * @param {void} - 无请求参数
 * @content_type application/x-www-form-urlencoded
 * @returns {{ success: boolean, message: string, code: number, result: AiResultHistoryVo[] }}
 *
 * @typedef {Object} AiResultHistoryVo
 * @property {number}  id              - 分析结果ID
 * @property {string}  diseaseName     - 病害名称
 * @property {string}  analysisResult  - 分析结果
 * @property {number}  confidenceScore - 置信度分数或分析进度信息
 * @property {string}  analysistime    - 分析时间
 * @property {number}  analysis_status - 任务分析状态: 0-待提交, 1-分析中, 2-已完成, 3-失败
 * @property {number}  timestamp       - 时间戳
 */
history: "/api/v1/aiResult/history",

  /**
   * 根据分析结果编号下载PDF报告
   * @method GET
   * @param {number} id - 分析结果ID
   * @returns {{ success: boolean, message: string, code: number, result: object, timestamp: number }}
   */
  downloadReport: "/api/v1/aiResult/downloadReport",

  /**
   * 根据编号获取分析结果详情
   * @method GET
   * @param {number} id - 分析结果ID
   * @returns {{ success: boolean, message: string, code: number, result: AiResultDetailVo, timestamp: number }}
   * @typedef {Object} AiResultDetailVo
   * @property {string} mainText - 主体标题
   * @property {string} desc - 描述信息
   * @property {string} categoryName - 分类名称
   * @property {string} finishAnalysisTime - 分析完成时间
   * @property {string} reportNo - 报告编号
   * @property {string} recommendation - 建议文本
   * @property {string} note - 备注信息
   * @property {string} disclaimer - 免责声明
   * @property {number} binaryConclusion - 二元结论标识（0=阴性，其他整数值=阳性）
   * @property {string} binaryConclusionText - 二元结论文本描述
   */
  detail: "/api/v1/aiResult/detail",
};
