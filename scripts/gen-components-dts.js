/**
 * 根据 pages.json easycom 规则扫描 cu-* 组件，生成 components.d.ts
 * 供 Volar（Vue - Official）识别模板标签并实现 Cmd+点击跳转
 *
 * easycom: ^cu-(.*) => @/components/cu-components/cu-$1/cu-$1.vue
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const cuDir = path.join(root, 'components/cu-components')
const outFile = path.join(root, 'components.d.ts')

/** cu-foo-bar => CuFooBar */
function toPascalCase(name) {
  return name
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

const entries = fs
  .readdirSync(cuDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name.startsWith('cu-'))
  .map((d) => {
    const tag = d.name
    const vuePath = `./components/cu-components/${tag}/${tag}.vue`
    const abs = path.join(cuDir, tag, `${tag}.vue`)
    if (!fs.existsSync(abs)) return null
    return `    ${toPascalCase(tag)}: typeof import('${vuePath}')['default']`
  })
  .filter(Boolean)
  .sort()
  .join('\n')

const content = `/* eslint-disable */
/* prettier-ignore */
/**
 * 自动生成：pnpm run gen:components-dts
 * 勿手改。新增 cu-* 组件后重新执行脚本。
 *
 * 配合 jsconfig.json，使 Volar 支持 <cu-*> 标签 Cmd+点击跳转。
 */
declare module 'vue' {
  export interface GlobalComponents {
${entries}
  }
}

export {}
`

fs.writeFileSync(outFile, content, 'utf8')
console.log(`[gen:components-dts] wrote ${entries.split('\n').length} components -> components.d.ts`)
