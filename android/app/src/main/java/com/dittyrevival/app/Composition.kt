package com.dittyrevival.app

import android.media.AudioAttributes
import android.media.MediaPlayer
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

const val MAX_MESSAGE = 140

// Original: activity_composition (CompositionTopCellView, DittyEditText,
// ButtonPlayPauseAlbumArt, CompositionScreenBottomSection with NEXT).
@Composable
fun CompositionScreen(state: AppState) {
    val draft = state.draft
    val preview = remember { PreviewPlayer() }
    rememberStopOnDispose { preview.stop() }

    Column(Modifier.fillMaxSize().background(Color.White).imePadding()) {
        DittyToolbar("", onBack = { preview.stop(); state.back() })
        // Top cell: the chosen song; tap to change it.
        Row(
            Modifier
                .fillMaxWidth()
                .background(Palette.cellBg)
                .clickable { preview.stop(); state.go(Screen.SongHome) }
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PlayPauseArt(draft.song, preview.playing, preview.loading, 72.dp) {
                val song = draft.song ?: return@PlayPauseArt
                if (preview.playing || preview.loading) preview.stop()
                else preview.play(state.api.previewUrl(draft.text.ifBlank { song.title }, song.id))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(draft.song?.title ?: "Pick a song", color = Palette.text, fontFamily = Fonts.archivo, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                draft.song?.artist?.takeIf { it.isNotBlank() }?.let {
                    Text("As made famous by $it", color = Palette.textSecondary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text("tap to change song", color = Palette.accent, fontSize = 12.sp)
            }
            Icon(Icons.Filled.ChevronRight, null, tint = Palette.textSecondary)
        }
        HorizontalDivider(color = Palette.divider)

        Box(Modifier.weight(1f).fillMaxWidth().padding(20.dp)) {
            BasicTextField(
                value = draft.text,
                onValueChange = { if (it.length <= MAX_MESSAGE) { draft.text = it; preview.stop() } },
                textStyle = TextStyle(color = Palette.compositionText, fontFamily = Fonts.archivo, fontSize = 30.sp, lineHeight = 36.sp),
                cursorBrush = SolidColor(Palette.accent),
                modifier = Modifier.fillMaxSize(),
                decorationBox = { inner ->
                    if (draft.text.isEmpty()) {
                        Text("type your message", color = Color(0x66575757), fontFamily = Fonts.archivo, fontSize = 30.sp, lineHeight = 36.sp)
                    }
                    inner()
                },
            )
            Text(
                "${draft.text.length}/$MAX_MESSAGE",
                color = Palette.textSecondary,
                fontSize = 12.sp,
                modifier = Modifier.align(Alignment.BottomEnd),
            )
        }
        NextButton(enabled = draft.text.isNotBlank() && draft.song != null) {
            preview.stop()
            state.go(Screen.Enhance)
        }
    }
}

// Streams the sung preview (song/play.mp4) from the backend.
class PreviewPlayer {
    var playing by mutableStateOf(false)
        private set
    var loading by mutableStateOf(false)
        private set
    private var player: MediaPlayer? = null

    fun play(url: String) {
        stop()
        loading = true
        player = MediaPlayer().apply {
            setAudioAttributes(AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            setDataSource(url)
            setOnPreparedListener { loading = false; playing = true; it.start() }
            setOnCompletionListener { stop() }
            setOnErrorListener { _, _, _ -> stop(); true }
            prepareAsync()
        }
    }

    fun stop() {
        player?.runCatching { stop() }
        player?.release()
        player = null
        playing = false
        loading = false
    }
}
