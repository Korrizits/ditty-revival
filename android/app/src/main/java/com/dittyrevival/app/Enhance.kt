package com.dittyrevival.app

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Gif
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

// Original: activity_enhance (preview with MusicMarqueeView on top,
// LIBRARY / GIFS / RECORD tabs below, then NEXT renders the ditty).
@Composable
fun EnhanceScreen(state: AppState) {
    val context = LocalContext.current
    val draft = state.draft
    val scope = rememberCoroutineScope()
    var tab by remember { mutableIntStateOf(0) }
    var rendering by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) { draft.background = uri; draft.backgroundIsGif = false }
    }
    val pickGif = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) { draft.background = uri; draft.backgroundIsGif = true }
    }
    val captureFile = remember { File(File(context.cacheDir, "capture"), "record.mp4").also { it.parentFile?.mkdirs() } }
    val captureUri = remember { FileProvider.getUriForFile(context, "${context.packageName}.files", captureFile) }
    // Some camera apps report "cancelled" even after writing the clip, so
    // trust a fresh, non-empty file over the result code.
    val record = rememberLauncherForActivityResult(ActivityResultContracts.CaptureVideo()) { _ ->
        if (captureFile.length() > 0) { draft.background = Uri.fromFile(captureFile); draft.backgroundIsGif = false }
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        Column(Modifier.fillMaxSize()) {
            DittyToolbar("enhance!", color = Color.Black, onBack = { state.back() })
            // Preview: the picked clip, or the default animated look.
            Box(Modifier.fillMaxWidth().aspectRatio(1f).background(Palette.brand)) {
                val bg = draft.background
                if (bg != null && !draft.backgroundIsGif) {
                    LoopingVideo(bg, Modifier.fillMaxSize(), muted = true)
                }
                Text(
                    draft.text.uppercase(),
                    color = Color.White,
                    fontFamily = Fonts.archivo,
                    fontSize = 26.sp,
                    lineHeight = 30.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.align(Alignment.Center).padding(24.dp),
                )
                MusicMarquee(
                    "${draft.song?.title ?: ""}  •  ${draft.song?.artist ?: ""}",
                    Modifier.align(Alignment.TopCenter).fillMaxWidth().background(Color(0x66000000)).padding(horizontal = 10.dp, vertical = 6.dp),
                )
                if (bg != null) {
                    Text(
                        if (draft.backgroundIsGif) "GIF added" else "clip added",
                        color = Color.White,
                        fontSize = 12.sp,
                        modifier = Modifier.align(Alignment.BottomStart).padding(10.dp).clip(RoundedCornerShape(10.dp)).background(Color(0x99000000)).padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                    IconButton(onClick = { draft.background = null }, modifier = Modifier.align(Alignment.BottomEnd)) {
                        Icon(Icons.Filled.Close, "remove clip", tint = Color.White)
                    }
                }
            }
            TabRow(
                selectedTabIndex = tab,
                containerColor = Color.Black,
                contentColor = Color.White,
                indicator = { pos -> TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(pos[tab]), color = Palette.green) },
            ) {
                listOf("LIBRARY", "GIFS", "RECORD").forEachIndexed { i, t ->
                    Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t, fontFamily = Fonts.archivo, fontSize = 13.sp) })
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                when (tab) {
                    0 -> EnhanceAction(Icons.Filled.VideoLibrary, "pick a video from your gallery") {
                        pickVideo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                    }
                    1 -> EnhanceAction(Icons.Filled.Gif, "add a gif that syncs to your text") {
                        pickGif.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.SingleMimeType("image/gif")))
                    }
                    else -> EnhanceAction(Icons.Filled.Videocam, "record a new one") {
                        captureFile.delete() // so an old take can't be mistaken for this one
                        record.launch(captureUri)
                    }
                }
            }
            if (error != null) Text(error!!, color = Palette.red, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
            NextButton {
                error = null
                rendering = true
                scope.launch {
                    val song = draft.song!!
                    val out = File(File(context.filesDir, "dittys"), "${UUID.randomUUID()}.mp4")
                    runCatching { state.api.render(draft.text, song.id, draft.background, out) }
                        .onSuccess { draft.rendered = it; state.go(Screen.Share) }
                        .onFailure { error = it.message ?: "Something went wrong" }
                    rendering = false
                }
            }
        }
        if (rendering) LoadingOverlay("preview loading please wait…", "making your ditty")
    }
}

@Composable
private fun EnhanceAction(icon: ImageVector, label: String, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .border(1.dp, Color(0x66FFFFFF), RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, null, tint = Palette.green, modifier = Modifier.size(48.dp))
        Spacer(Modifier.height(10.dp))
        Text(label, color = Color.White, fontSize = 15.sp, textAlign = TextAlign.Center)
    }
}
