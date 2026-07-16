/**
 * @description 根据 tokens 生成 CSS/SCSS/JS 变量，并做 uni-app 后处理（与 app-basics2 一致）
 */
import fs from 'fs'
import { exec } from 'child_process'
import { FILE_STATIC_BASE_URL } from './common/config.js'

const variablesScssPath = './common/style/variables.scss'
const variablesCssPath = './common/style/variables.css'

;(async function main() {
  console.log(FILE_STATIC_BASE_URL)

  try {
    const ecRes = await execCmd('npx style-dictionary build -c style.dictionary.config.json')
    if (ecRes.code) return console.log(ecRes.message)

    const variablesScssData = fs.readFileSync(variablesScssPath, 'utf8')
    console.log(variablesScssData)

    fs.writeFileSync(
      variablesScssPath,
      `${variablesScssData}$static-base-url: '${FILE_STATIC_BASE_URL}'; // 静态资源路径`,
    )

    const variablesCssData = fs.readFileSync(variablesCssPath, 'utf8')
    fs.writeFileSync(
      variablesCssPath,
      variablesCssData.replace(':root {', ':root, page {'),
    )
    console.log('CSS变量已更新: :root, page')
  } catch (error) {
    console.log(error)
  }
})()

/**
 * @description 执行终端命令
 * @param {string} cmdStr 命令字符串
 */
function execCmd(cmdStr) {
  return new Promise((resolve) => {
    exec(cmdStr, { maxBuffer: 1024 * 1024 * 1000 }, (error, stdout) => {
      if (error) {
        resolve({ code: 1, message: `终端执行失败：${error}` })
        return
      }
      resolve({ code: 0, message: '执行成功', data: stdout })
    })
  })
}
