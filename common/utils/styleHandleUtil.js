import { getDataType } from '@/common/utils/util.js'

/**
 * @description 将对象样式转为行内 style 字符串
 * @param {Object} stylesObj
 */
export function convertStyles(stylesObj) {
  if (getDataType(stylesObj) !== 'object') return ''

  const camelCaseToDash = /([a-z])([A-Z])/g

  return Object.keys(stylesObj)
    .reduce((stylesStr, key) => {
      const value = stylesObj[key]
      if (value == null) return stylesStr
      const cssKey = key.replace(camelCaseToDash, '$1-$2').toLowerCase()
      return `${stylesStr}${cssKey}: ${value}; `
    }, '')
    .trim()
}
