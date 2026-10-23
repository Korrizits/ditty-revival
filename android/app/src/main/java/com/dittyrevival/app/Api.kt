package com.dittyrevival.app

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

data class Song(val id: String, val title: String, val artist: String, val mood: String, val category: String)

// Client for the revival backend (backend/src/server.js).
class Api(private val context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var baseUrl: String
        get() = prefs.getString("backend", BuildConfig.DEFAULT_BACKEND)!!.trimEnd('/')
        set(value) = prefs.edit().putString("backend", value.trim().trimEnd('/')).apply()

    suspend fun songs(): List<Song> = withContext(Dispatchers.IO) {
        val body = request("$baseUrl/song/list").inputStream.bufferedReader().readText()
        val data = JSONObject(body).getJSONArray("data")
        (0 until data.length()).map { i ->
            val s = data.getJSONObject(i)
            Song(s.getString("id"), s.getString("title"), s.optString("artist"), s.optString("mood"), s.optString("category", "Songs"))
        }
    }

    private fun query(text: String, songId: String) =
        "text=${enc(text)}&song=${enc(songId)}&language=en"

    // The sung audio on its own, for the composition-screen preview.
    fun previewUrl(text: String, songId: String) = "$baseUrl/song/play.mp4?${query(text, songId)}"

    // Renders the finished 480x480 clip. A picked video/GIF becomes the
    // background (POSTed as the body); without one the server draws the
    // animated color cards.
    suspend fun render(text: String, songId: String, background: Uri?, out: File): File = withContext(Dispatchers.IO) {
        val conn = request("$baseUrl/song/video.mp4?${query(text, songId)}", connect = false)
        if (background != null) {
            val type = context.contentResolver.getType(background) ?: "video/mp4"
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", if (type == "image/gif") type else normalizeVideo(type))
            context.contentResolver.openInputStream(background)!!.use { input ->
                conn.outputStream.use { input.copyTo(it) }
            }
        }
        if (conn.responseCode != 200) {
            val err = conn.errorStream?.bufferedReader()?.readText().orEmpty()
            throw IOException("Render failed (${conn.responseCode}): $err")
        }
        out.parentFile?.mkdirs()
        conn.inputStream.use { input -> out.outputStream().use { input.copyTo(it) } }
        out
    }

    private fun normalizeVideo(type: String) = when (type) {
        "video/quicktime", "video/webm" -> type
        else -> "video/mp4"
    }

    private fun request(url: String, connect: Boolean = true): HttpURLConnection {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 120_000
        if (connect && conn.responseCode != 200) throw IOException("HTTP ${conn.responseCode} from $url")
        return conn
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
}
