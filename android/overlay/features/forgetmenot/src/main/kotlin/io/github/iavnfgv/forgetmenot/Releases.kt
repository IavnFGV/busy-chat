package io.github.iavnfgv.forgetmenot

import org.json.JSONArray
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class Release(val version: String, val build: Int, val notes: String, val apkUrl: String)

/** Выпуски приложения. В том же репозитории живёт сервер, поэтому смотрим только на теги android-v. */
object Releases {
    private val tag = Regex("""android-v(\d+(?:\.\d+)*)-build\.(\d+)""")

    /** Выпуски новее [build], самый новый первым. */
    fun newerThan(build: Int): List<Release> = parse(download()).filter { it.build > build }

    fun parse(json: String): List<Release> {
        val list = JSONArray(json)
        return (0 until list.length()).map(list::getJSONObject).mapNotNull { item ->
            val (version, build) = tag.matchEntire(item.getString("tag_name"))?.destructured ?: return@mapNotNull null
            if (item.optBoolean("draft") || item.optBoolean("prerelease")) return@mapNotNull null
            val assets = item.getJSONArray("assets")
            val apk = (0 until assets.length()).map(assets::getJSONObject)
                .firstOrNull { it.getString("name").endsWith(".apk") } ?: return@mapNotNull null
            Release(version, build.toInt(), plain(if (item.isNull("body")) "" else item.getString("body")), apk.getString("browser_download_url"))
        }.sortedByDescending { it.build }
    }

    /** Описание выпуска написано в Markdown, на экране нужен просто текст. */
    private fun plain(markdown: String): String = markdown.lines().joinToString("\n") { line ->
        line.trimEnd().replace(Regex("^#+ +"), "").replace(Regex("^[-*] +"), "• ").replace("**", "").replace("`", "")
    }.trim()

    private fun download(): String {
        val connection = URL("https://api.github.com/repos/${ForgetMeNot.REPO}/releases?per_page=50").openConnection() as HttpURLConnection
        connection.connectTimeout = 15_000
        connection.readTimeout = 15_000
        connection.setRequestProperty("Accept", "application/vnd.github+json")
        try {
            if (connection.responseCode != 200) throw IOException("HTTP ${connection.responseCode}")
            return connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }
}
