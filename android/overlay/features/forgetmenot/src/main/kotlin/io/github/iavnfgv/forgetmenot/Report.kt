package io.github.iavnfgv.forgetmenot

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Отзыв в формате Report Hub: https://github.com/IavnFGV/report-hub/blob/main/docs/report-format.md
 * [text] – ровно то, что человек видит на экране и что уходит.
 */
class Report(val text: String) {
    fun zip(): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            zip.putNextEntry(ZipEntry("report-hub/envelope.json"))
            zip.write(text.toByteArray())
            zip.closeEntry()
            // Хаб требует этот файл. Журнала у нас нет, поэтому он пустой.
            zip.putNextEntry(ZipEntry("report-hub/events.jsonl"))
            zip.closeEntry()
        }
        return bytes.toByteArray()
    }

    companion object {
        const val MAX_TEXT = 20_000
        const val MAX_CONTACT = 200

        fun create(
            bug: Boolean,
            description: String,
            contact: String,
            createdUtc: String,
            installationId: String,
            version: String,
            build: Int,
            commit: String,
            platform: Map<String, String>,
        ): Report {
            val json = JSONObject()
                .put("format", 1)
                .put("app", "forget-me-not")
                .put("version", version)
                .put("build", build)
                .put("kind", if (bug) "bug" else "feedback")
                .put("description", description.trim().take(MAX_TEXT))
                .put("contact", contact.trim().take(MAX_CONTACT).ifEmpty { JSONObject.NULL })
                .put("created_utc", createdUtc)
                .put("installation_id", installationId)
                .put("platform", JSONObject(platform.mapValues { it.value.take(100) }))
            if (commit.isNotEmpty()) json.put("source", JSONObject().put("repo", ForgetMeNot.REPO).put("commit", commit))
            // org.json пишет «/» как «\/»: для чтения глазами это лишнее.
            return Report(json.toString(2).replace("\\/", "/"))
        }
    }
}

/** Код ответа хаба: 201 – принят, 200 – такой уже был. Нет связи – [IOException]. */
fun send(archive: File, url: String, token: String): Int {
    val boundary = "forget-me-not-${System.nanoTime()}"
    val head = "--$boundary\r\nContent-Disposition: form-data; name=\"attachment\"; filename=\"report.zip\"\r\n" +
        "Content-Type: application/zip\r\n\r\n"
    val body = head.toByteArray() + archive.readBytes() + "\r\n--$boundary--\r\n".toByteArray()
    val connection = URL("${url.trimEnd('/')}/v1/reports").openConnection() as HttpURLConnection
    try {
        connection.connectTimeout = 15_000
        connection.readTimeout = 30_000
        connection.requestMethod = "POST"
        connection.doOutput = true
        connection.setFixedLengthStreamingMode(body.size)
        connection.setRequestProperty("Authorization", "Bearer $token")
        connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        connection.outputStream.use { it.write(body) }
        return connection.responseCode
    } finally {
        connection.disconnect()
    }
}
