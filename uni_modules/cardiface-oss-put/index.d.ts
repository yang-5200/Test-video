declare module '@/uni_modules/cardiface-oss-put' {
  export type PutOssPartProgress = {
    transferred: number
    total: number
  }

  export type PutOssPartSuccess = {
    errCode: number
    errMsg: string
    statusCode: number
    transferred: number
  }

  export type PutOssPartFail = {
    errCode: number
    errMsg: string
    aborted: boolean
    statusCode?: number
  }

  export type PutOssPartOptions = {
    filePath: string
    offset: number
    size: number
    url: string
    connectTimeout?: number
    readTimeout?: number
    writeChunkSize?: number
    progressInterval?: number
    onProgress?: (res: PutOssPartProgress) => void
    success?: (res: PutOssPartSuccess) => void
    fail?: (res: PutOssPartFail) => void
    complete?: (res: any) => void
  }

  export type NativeFileFail = {
    errCode: number
    errMsg: string
  }

  export type NativeComputeFileMd5Success = {
    errCode: number
    errMsg: string
    md5: string
    fileSize: number
  }

  export type NativeComputeFileMd5Options = {
    filePath: string
    success?: (res: NativeComputeFileMd5Success) => void
    fail?: (res: NativeFileFail) => void
    complete?: (res: any) => void
  }

  export type NativeReadFileChunkSuccess = {
    errCode: number
    errMsg: string
    base64: string
    byteLength: number
  }

  export type NativeReadFileChunkOptions = {
    filePath: string
    offset: number
    size: number
    success?: (res: NativeReadFileChunkSuccess) => void
    fail?: (res: NativeFileFail) => void
    complete?: (res: any) => void
  }

  export type NativeCopyFileSuccess = {
    errCode: number
    errMsg: string
    path: string
  }

  export type NativeCopyFileOptions = {
    srcPath: string
    destFileName?: string
    success?: (res: NativeCopyFileSuccess) => void
    fail?: (res: NativeFileFail) => void
    complete?: (res: any) => void
  }

  export type NativeFileSizeSuccess = {
    errCode: number
    errMsg: string
    size: number
  }

  export type NativeFileSizeOptions = {
    filePath: string
    success?: (res: NativeFileSizeSuccess) => void
    fail?: (res: NativeFileFail) => void
    complete?: (res: any) => void
  }

  export function putOssPart(options: PutOssPartOptions): void
  export function abortOssPut(): void
  export function isOssPutBusy(): boolean

  export function nativeComputeFileMd5(options: NativeComputeFileMd5Options): void
  export function nativeReadFileChunk(options: NativeReadFileChunkOptions): void
  export function nativeCopyFile(options: NativeCopyFileOptions): void
  export function nativeFileSize(options: NativeFileSizeOptions): void
}
