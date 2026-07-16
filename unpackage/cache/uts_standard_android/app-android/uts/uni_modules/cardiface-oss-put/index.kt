@file:Suppress("UNCHECKED_CAST", "USELESS_CAST", "INAPPLICABLE_JVM_NAME", "UNUSED_ANONYMOUS_PARAMETER", "SENSELESS_COMPARISON", "NAME_SHADOWING", "UNNECESSARY_NOT_NULL_ASSERTION")
package uts.sdk.modules.cardifaceOssPut
import io.dcloud.uniapp.*
import io.dcloud.uniapp.extapi.*
import io.dcloud.unicloud.*
import io.dcloud.uts.*
import io.dcloud.uts.Map
import io.dcloud.uts.Set
import java.io.BufferedReader
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.io.InputStreamReader
import java.io.OutputStream
import java.lang.StringBuilder
import java.net.HttpURLConnection
import java.net.URL
import java.nio.MappedByteBuffer
import java.nio.channels.Channels
import java.nio.channels.FileChannel
import java.nio.channels.WritableByteChannel
import kotlin.properties.Delegates
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import io.dcloud.uts.UTSAndroid
open class PutOssPartProgress (
    @JsonNotNull
    open var transferred: Number,
    @JsonNotNull
    open var total: Number,
) : UTSObject(), IUTSSourceMap {
    override fun `__$getOriginalPosition`(): UTSSourceMapPosition? {
        return UTSSourceMapPosition("PutOssPartProgress", "uni_modules/cardiface-oss-put/utssdk/interface.uts", 5, 13)
    }
}
open class PutOssPartSuccess (
    @JsonNotNull
    open var errCode: Number,
    @JsonNotNull
    open var errMsg: String,
    @JsonNotNull
    open var statusCode: Number,
    @JsonNotNull
    open var transferred: Number,
) : UTSObject(), IUTSSourceMap {
    override fun `__$getOriginalPosition`(): UTSSourceMapPosition? {
        return UTSSourceMapPosition("PutOssPartSuccess", "uni_modules/cardiface-oss-put/utssdk/interface.uts", 11, 13)
    }
}
open class PutOssPartFail (
    @JsonNotNull
    open var errCode: Number,
    @JsonNotNull
    open var errMsg: String,
    @JsonNotNull
    open var aborted: Boolean = false,
    open var statusCode: Number? = null,
) : UTSObject(), IUTSSourceMap {
    override fun `__$getOriginalPosition`(): UTSSourceMapPosition? {
        return UTSSourceMapPosition("PutOssPartFail", "uni_modules/cardiface-oss-put/utssdk/interface.uts", 19, 13)
    }
}
open class PutOssPartOptions (
    @JsonNotNull
    open var filePath: String,
    @JsonNotNull
    open var offset: Number,
    @JsonNotNull
    open var size: Number,
    @JsonNotNull
    open var url: String,
    open var connectTimeout: Number? = null,
    open var readTimeout: Number? = null,
    open var writeChunkSize: Number? = null,
    open var progressInterval: Number? = null,
    open var onProgress: ((res: PutOssPartProgress) -> Unit)? = null,
    open var success: ((res: PutOssPartSuccess) -> Unit)? = null,
    open var fail: ((res: PutOssPartFail) -> Unit)? = null,
    open var complete: ((res: Any) -> Unit)? = null,
) : UTSObject(), IUTSSourceMap {
    override fun `__$getOriginalPosition`(): UTSSourceMapPosition? {
        return UTSSourceMapPosition("PutOssPartOptions", "uni_modules/cardiface-oss-put/utssdk/interface.uts", 26, 13)
    }
}
var activeConn: HttpURLConnection? = null
var abortedFlag: Boolean = false
var busyFlag: Boolean = false
fun normalizePath(raw: String): String {
    if (raw.indexOf("file://") == 0) {
        return raw.substring(7)
    }
    return raw
}
fun notifyProgress(options: PutOssPartOptions, transferred: Number, total: Number): Unit {
    val cb = options.onProgress
    if (cb == null) {
        return
    }
    val payload = PutOssPartProgress(transferred = transferred, total = total)
    UTSAndroid.getDispatcher("main").async(fun(_) {
        try {
            cb(payload)
        }
         catch (e: Throwable) {}
    }
    , null)
}
fun finishSuccess(options: PutOssPartOptions, statusCode: Number, transferred: Number): Unit {
    val res = PutOssPartSuccess(errCode = 0, errMsg = "putOssPart:ok", statusCode = statusCode, transferred = transferred)
    UTSAndroid.getDispatcher("main").async(fun(_) {
        try {
            options.success?.invoke(res)
        }
         catch (e: Throwable) {}
        try {
            options.complete?.invoke(res)
        }
         catch (e: Throwable) {}
    }
    , null)
}
fun finishFail(options: PutOssPartOptions, errCode: Number, errMsg: String, aborted: Boolean, statusCode: Number = 0): Unit {
    val res = PutOssPartFail(errCode = errCode, errMsg = errMsg, aborted = aborted, statusCode = statusCode)
    UTSAndroid.getDispatcher("main").async(fun(_) {
        try {
            options.fail?.invoke(res)
        }
         catch (e: Throwable) {}
        try {
            options.complete?.invoke(res)
        }
         catch (e: Throwable) {}
    }
    , null)
}
fun closeQuiet(conn: HttpURLConnection?, os: OutputStream?, wch: WritableByteChannel?, fis: FileInputStream?, fch: FileChannel?): Unit {
    if (wch != null) {
        try {
            wch.close()
        }
         catch (e: Throwable) {}
    }
    if (os != null) {
        try {
            os.close()
        }
         catch (e: Throwable) {}
    }
    if (fch != null) {
        try {
            fch.close()
        }
         catch (e: Throwable) {}
    }
    if (fis != null) {
        try {
            fis.close()
        }
         catch (e: Throwable) {}
    }
    if (conn != null) {
        try {
            conn.disconnect()
        }
         catch (e: Throwable) {}
    }
}
fun readErrorBody(conn: HttpURLConnection): String {
    var body = ""
    try {
        val errStream: InputStream? = conn.getErrorStream()
        if (errStream == null) {
            return body
        }
        val reader = BufferedReader(InputStreamReader(errStream, "UTF-8"))
        val sb = StringBuilder()
        var line: String? = reader.readLine()
        while(line != null){
            sb.append(line)
            line = reader.readLine()
        }
        reader.close()
        body = sb.toString()
        if (body.length > 200) {
            body = body.substring(0, 200)
        }
    }
     catch (e: Throwable) {}
    return body
}
fun doPutOnIoThread(options: PutOssPartOptions): Unit {
    var conn: HttpURLConnection? = null
    var os: OutputStream? = null
    var wch: WritableByteChannel? = null
    var fis: FileInputStream? = null
    var fch: FileChannel? = null
    var transferred: Int = 0
    val intOffset: Int = Math.floor(options.offset).toInt()
    val intSize: Int = Math.floor(options.size).toInt()
    val connectTimeout: Int = (if (options.connectTimeout != null) {
        options.connectTimeout!!
    } else {
        20000
    }
    ).toInt()
    val readTimeout: Int = (if (options.readTimeout != null) {
        options.readTimeout!!
    } else {
        8000
    }
    ).toInt()
    val writeChunkSize: Int = (if (options.writeChunkSize != null) {
        options.writeChunkSize!!
    } else {
        32768
    }
    ).toInt()
    val progressInterval: Int = (if (options.progressInterval != null) {
        options.progressInterval!!
    } else {
        262144
    }
    ).toInt()
    val path = normalizePath(options.filePath)
    try {
        if (abortedFlag) {
            finishFail(options, 1002, "putOssPart:aborted before start", true)
            return
        }
        val srcFile = File(path)
        if (!srcFile.exists()) {
            finishFail(options, 1001, "putOssPart:fail file not found: " + path, false)
            return
        }
        val urlObj = URL(options.url)
        conn = urlObj.openConnection() as HttpURLConnection
        activeConn = conn
        conn.setRequestMethod("PUT")
        conn.setDoOutput(true)
        conn.setDoInput(true)
        conn.setRequestProperty("Content-Type", "")
        conn.setRequestProperty("Connection", "close")
        conn.setFixedLengthStreamingMode(intSize)
        conn.setConnectTimeout(connectTimeout)
        conn.setReadTimeout(readTimeout)
        conn.setInstanceFollowRedirects(false)
        conn.setUseCaches(false)
        if (abortedFlag) {
            closeQuiet(conn, null, null, null, null)
            activeConn = null
            finishFail(options, 1002, "putOssPart:aborted", true)
            return
        }
        os = conn.getOutputStream()
        wch = Channels.newChannel(os!!)
        fis = FileInputStream(srcFile)
        fch = fis!!.getChannel()
        val mapped: MappedByteBuffer = fch!!.map(FileChannel.MapMode.READ_ONLY, intOffset.toLong(), intSize.toLong())
        var nextProgress: Int = progressInterval
        console.log("[cardiface-oss-put] PUT start offset=" + intOffset + " size=" + intSize, " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:198")
        while(mapped.hasRemaining()){
            if (abortedFlag) {
                console.log("[cardiface-oss-put] aborted during write, transferred=" + transferred, " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:202")
                closeQuiet(conn, os, wch, fis, fch)
                activeConn = null
                wch = null
                os = null
                fis = null
                fch = null
                conn = null
                finishFail(options, 1002, "putOssPart:aborted during write", true)
                return
            }
            val remaining: Int = mapped.remaining()
            val writeSize: Int = if (remaining > writeChunkSize) {
                writeChunkSize
            } else {
                remaining
            }
            val oldLimit: Int = mapped.limit()
            mapped.limit(mapped.position() + writeSize)
            val written: Int = wch!!.write(mapped)
            mapped.limit(oldLimit)
            if (written <= 0) {
                break
            }
            transferred += written
            if (progressInterval > 0 && transferred >= nextProgress) {
                nextProgress += progressInterval
                notifyProgress(options, transferred, intSize)
            }
        }
        if (abortedFlag) {
            closeQuiet(conn, os, wch, fis, fch)
            activeConn = null
            finishFail(options, 1002, "putOssPart:aborted before response", true)
            return
        }
        console.log("[cardiface-oss-put] write 100%, close+getResponseCode on io thread", " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:238")
        try {
            if (wch != null) {
                wch!!.close()
            }
        }
         catch (e: Throwable) {}
        wch = null
        try {
            if (os != null) {
                os!!.close()
            }
        }
         catch (e: Throwable) {}
        os = null
        try {
            if (fch != null) {
                fch!!.close()
            }
        }
         catch (e: Throwable) {}
        fch = null
        try {
            if (fis != null) {
                fis!!.close()
            }
        }
         catch (e: Throwable) {}
        fis = null
        if (abortedFlag) {
            closeQuiet(conn, null, null, null, null)
            activeConn = null
            finishFail(options, 1002, "putOssPart:aborted during close", true)
            return
        }
        var statusCode: Int = -1
        try {
            statusCode = conn!!.getResponseCode()
        }
         catch (e: Throwable) {
            if (abortedFlag) {
                closeQuiet(conn, null, null, null, null)
                activeConn = null
                finishFail(options, 1002, "putOssPart:aborted during getResponseCode", true)
                return
            }
            val msg = "" + e
            closeQuiet(conn, null, null, null, null)
            activeConn = null
            finishFail(options, 1004, "putOssPart:fail getResponseCode: " + msg, false)
            return
        }
        if (abortedFlag) {
            closeQuiet(conn, null, null, null, null)
            activeConn = null
            finishFail(options, 1002, "putOssPart:aborted after response", true)
            return
        }
        console.log("[cardiface-oss-put] responseCode=" + statusCode + " transferred=" + transferred, " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:289")
        if (statusCode >= 200 && statusCode < 300) {
            try {
                conn!!.disconnect()
            }
             catch (e: Throwable) {}
            activeConn = null
            conn = null
            finishSuccess(options, statusCode, transferred)
            return
        }
        val errBody = readErrorBody(conn!!)
        try {
            conn!!.disconnect()
        }
         catch (e: Throwable) {}
        activeConn = null
        conn = null
        finishFail(options, 1003, "putOssPart:fail HTTP " + statusCode + " " + errBody, false, statusCode)
    }
     catch (e: Throwable) {
        if (abortedFlag) {
            closeQuiet(conn, os, wch, fis, fch)
            activeConn = null
            finishFail(options, 1002, "putOssPart:aborted", true)
            return
        }
        val msg = "" + e
        console.log("[cardiface-oss-put] exception: " + msg, " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:318")
        closeQuiet(conn, os, wch, fis, fch)
        activeConn = null
        finishFail(options, 1005, "putOssPart:fail " + msg, false)
    }
}
fun putOssPart(options: PutOssPartOptions): Unit {
    if (busyFlag) {
        finishFail(options, 1006, "putOssPart:fail busy (previous put not finished)", false)
        return
    }
    if (options.filePath == null || options.filePath.length == 0) {
        finishFail(options, 1001, "putOssPart:fail empty filePath", false)
        return
    }
    if (options.url == null || options.url.length == 0) {
        finishFail(options, 1001, "putOssPart:fail empty url", false)
        return
    }
    if (options.size <= 0) {
        finishFail(options, 1001, "putOssPart:fail invalid size", false)
        return
    }
    abortedFlag = false
    busyFlag = true
    UTSAndroid.getDispatcher("io").async(fun(_) {
        try {
            doPutOnIoThread(options)
        }
         finally {
            busyFlag = false
        }
    }
    , null)
}
fun abortOssPut(): Unit {
    abortedFlag = true
    val conn = activeConn
    if (conn != null) {
        try {
            console.log("[cardiface-oss-put] abortOssPut disconnect", " at uni_modules/cardiface-oss-put/utssdk/app-android/index.uts:361")
            conn.disconnect()
        }
         catch (e: Throwable) {}
    }
}
fun isOssPutBusy(): Boolean {
    return busyFlag
}
open class PutOssPartOptionsJSONObject : UTSJSONObject() {
    open lateinit var filePath: String
    open lateinit var offset: Number
    open lateinit var size: Number
    open lateinit var url: String
    open var connectTimeout: Number? = null
    open var readTimeout: Number? = null
    open var writeChunkSize: Number? = null
    open var progressInterval: Number? = null
    open var onProgress: UTSCallback? = null
    open var success: UTSCallback? = null
    open var fail: UTSCallback? = null
    open var complete: UTSCallback? = null
}
fun putOssPartByJs(options: PutOssPartOptionsJSONObject): Unit {
    return putOssPart(PutOssPartOptions(filePath = options.filePath, offset = options.offset, size = options.size, url = options.url, connectTimeout = options.connectTimeout, readTimeout = options.readTimeout, writeChunkSize = options.writeChunkSize, progressInterval = options.progressInterval, onProgress = fun(res: PutOssPartProgress): Unit {
        options.onProgress?.invoke(res)
    }
    , success = fun(res: PutOssPartSuccess): Unit {
        options.success?.invoke(res)
    }
    , fail = fun(res: PutOssPartFail): Unit {
        options.fail?.invoke(res)
    }
    , complete = fun(res: Any): Unit {
        options.complete?.invoke(res)
    }
    ))
}
fun abortOssPutByJs(): Unit {
    return abortOssPut()
}
fun isOssPutBusyByJs(): Boolean {
    return isOssPutBusy()
}
