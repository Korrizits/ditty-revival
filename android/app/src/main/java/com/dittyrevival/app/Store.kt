package com.dittyrevival.app

import android.content.ContentValues
import android.content.Context
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class Ditty(
    val id: String,
    val songId: String,
    val songTitle: String,
    val text: String,
    val caption: String,
    val isPrivate: Boolean,
    val createdAt: Long,
) {
    fun file(context: Context) = File(File(context.filesDir, "dittys"), "$id.mp4")
}

// The user's dittys, kept on the device (the original kept them on Zya's
// servers): videos in files/dittys, metadata in dittys.json.
class Store(private val context: Context) {
    private val index = File(context.filesDir, "dittys.json")

    fun all(): List<Ditty> {
        if (!index.exists()) return emptyList()
        val arr = JSONArray(index.readText())
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Ditty(o.getString("id"), o.getString("songId"), o.getString("songTitle"), o.getString("text"),
                o.optString("caption"), o.optBoolean("isPrivate"), o.getLong("createdAt"))
        }.filter { it.file(context).exists() }.sortedByDescending { it.createdAt }
    }

    fun save(d: Ditty) = writeAll(all().filter { it.id != d.id } + d)

    fun delete(d: Ditty) {
        d.file(context).delete()
        writeAll(all().filter { it.id != d.id })
    }

    private fun writeAll(list: List<Ditty>) {
        val arr = JSONArray()
        list.forEach {
            arr.put(JSONObject().put("id", it.id).put("songId", it.songId).put("songTitle", it.songTitle)
                .put("text", it.text).put("caption", it.caption).put("isPrivate", it.isPrivate).put("createdAt", it.createdAt))
        }
        index.writeText(arr.toString())
    }

    // "save to camera roll"
    fun saveToGallery(file: File): Boolean = runCatching {
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, "ditty_${System.currentTimeMillis()}.mp4")
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/DittyRevival")
        }
        val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)!!
        context.contentResolver.openOutputStream(uri)!!.use { out -> file.inputStream().use { it.copyTo(out) } }
        true
    }.getOrDefault(false)
}
