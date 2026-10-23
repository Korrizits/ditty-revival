package com.dittyrevival.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Sms
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import java.io.File

// Original: activity_share_new (ditty preview, post/private toggles, caption,
// "Share" options, and the POST / SAVE PRIVATE button).
@Composable
fun ShareScreen(state: AppState) {
    val context = LocalContext.current
    val draft = state.draft
    val file = draft.rendered ?: return
    var isPrivate by remember { mutableStateOf(false) }
    var caption by remember { mutableStateOf("") }

    Column(Modifier.fillMaxSize().background(Color.White).imePadding()) {
        DittyToolbar("Share", onBack = { state.back() })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            LoopingVideo(Uri.fromFile(file), Modifier.fillMaxWidth().aspectRatio(1f))
            ToggleRow("post to your profile", !isPrivate) { isPrivate = !it }
            HorizontalDivider(color = Palette.divider)
            ToggleRow("keep it private", isPrivate) { isPrivate = it }
            HorizontalDivider(color = Palette.divider)
            Box(Modifier.fillMaxWidth().padding(16.dp)) {
                BasicTextField(
                    value = caption,
                    onValueChange = { caption = it.take(200) },
                    textStyle = TextStyle(color = Palette.text, fontSize = 15.sp),
                    cursorBrush = SolidColor(Palette.accent),
                    modifier = Modifier.fillMaxWidth(),
                    decorationBox = { inner ->
                        if (caption.isEmpty()) Text("caption and #tag #ditty", color = Color(0xFF666666), fontSize = 15.sp)
                        inner()
                    },
                )
            }
            HorizontalDivider(color = Palette.divider)
            Text("Share", color = Palette.text, fontFamily = Fonts.archivo, fontSize = 15.sp, modifier = Modifier.padding(16.dp))
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                ShareOption(Icons.Filled.Download, "save", Palette.green) {
                    val ok = state.store.saveToGallery(file)
                    Toast.makeText(context, if (ok) "Your ditty has been saved to the gallery." else "Couldn't save to the gallery", Toast.LENGTH_SHORT).show()
                }
                ShareOption(Icons.Filled.Sms, "messages", Color(0xFF0084FF)) { shareVideo(context, file, "com.google.android.apps.messaging") }
                ShareOption(Icons.Filled.Share, "instagram", Color(0xFFD83E95)) { shareVideo(context, file, "com.instagram.android") }
                ShareOption(Icons.Filled.Share, "snapchat", Color(0xFFF7EB20)) { shareVideo(context, file, "com.snapchat.android") }
                ShareOption(Icons.Filled.MoreHoriz, "more", Color(0xFF8E8E8E)) { shareVideo(context, file, null) }
            }
            Spacer(Modifier.height(24.dp))
        }
        NextButton(label = if (isPrivate) "SAVE PRIVATE" else "POST") {
            val song = draft.song!!
            val ditty = Ditty(file.nameWithoutExtension, song.id, song.title, draft.text, caption, isPrivate, System.currentTimeMillis())
            state.store.save(ditty)
            state.refreshDittys()
            draft.reset()
            Toast.makeText(context, "Success! Your ditty is ready to share", Toast.LENGTH_SHORT).show()
            state.home()
        }
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    // The whole row toggles, not just the switch.
    Row(Modifier.fillMaxWidth().clickable { onChange(!checked) }.padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Palette.text, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Switch(checked, onChange, colors = SwitchDefaults.colors(checkedTrackColor = Palette.accent))
    }
}

@Composable
private fun ShareOption(icon: ImageVector, label: String, color: Color, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.clickable(onClick = onClick).padding(6.dp)) {
        Box(Modifier.size(52.dp).clip(CircleShape).background(color), contentAlignment = Alignment.Center) {
            Icon(icon, label, tint = Color.White)
        }
        Text(label, color = Palette.textSecondary, fontSize = 11.sp)
    }
}

// Shares the video through the system sheet, or straight to one app when it's installed.
fun shareVideo(context: Context, file: File, packageName: String?) {
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "video/mp4"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val installed = packageName != null && runCatching { context.packageManager.getPackageInfo(packageName, 0) }.isSuccess
    if (installed) send.setPackage(packageName)
    context.startActivity(if (installed) send else Intent.createChooser(send, "Share your ditty"))
}

// Full-screen playback of a saved ditty (original: activity_single_dittyview).
@Composable
fun WatchScreen(state: AppState, ditty: Ditty) {
    val context = LocalContext.current
    val file = ditty.file(context)
    Column(Modifier.fillMaxSize().background(Color.Black)) {
        DittyToolbar(ditty.songTitle, color = Color.Black, onBack = { state.back() }) {
            IconButton(onClick = { shareVideo(context, file, null) }) { Icon(Icons.Filled.Share, "share", tint = Color.White) }
            IconButton(onClick = {
                state.store.delete(ditty)
                state.refreshDittys()
                state.back()
            }) { Icon(Icons.Filled.Delete, "delete", tint = Color.White) }
        }
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            LoopingVideo(Uri.fromFile(file), Modifier.fillMaxWidth().aspectRatio(1f))
        }
        if (ditty.caption.isNotBlank()) Text(ditty.caption, color = Color.White, fontSize = 15.sp, modifier = Modifier.padding(16.dp))
    }
}
