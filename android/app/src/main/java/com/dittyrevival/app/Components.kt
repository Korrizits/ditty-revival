package com.dittyrevival.app

import android.media.MediaPlayer
import android.net.Uri
import android.widget.VideoView
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView

// Square cover in the song's mood colors with its title, standing in for the
// original's licensed album art.
@Composable
fun AlbumArt(song: Song?, size: Dp, modifier: Modifier = Modifier) {
    val colors = moodColors(song?.mood ?: "")
    Box(
        modifier
            .size(size)
            .clip(RoundedCornerShape(4.dp))
            .background(Brush.linearGradient(colors)),
        contentAlignment = Alignment.Center,
    ) {
        if (song == null) {
            Icon(Icons.Filled.MusicNote, null, tint = Color.White, modifier = Modifier.size(size / 2))
        } else {
            Text(
                song.title.uppercase(),
                color = Color.White,
                fontFamily = Fonts.bebas,
                fontSize = (size.value / 4.2f).sp,
                lineHeight = (size.value / 4.4f).sp,
                textAlign = TextAlign.Center,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(6.dp),
            )
        }
    }
}

// Toolbar used across screens (original: AppBarLayout + Toolbar).
@Composable
fun DittyToolbar(title: String, color: Color = Palette.homeBar, onBack: (() -> Unit)? = null, actions: @Composable () -> Unit = {}) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(color)
            .height(56.dp)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack) { Icon(Icons.Filled.ArrowBack, "back", tint = Color.White) }
        } else {
            Spacer(Modifier.width(12.dp))
        }
        Text(title, color = Color.White, fontFamily = Fonts.archivo, fontSize = 18.sp, modifier = Modifier.weight(1f))
        actions()
    }
}

// Original: view_next_button (a full-width bar at the bottom of the flow).
@Composable
fun NextButton(label: String = "NEXT", enabled: Boolean = true, onClick: () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(56.dp)
            .background(if (enabled) Palette.brandHorizontal else Brush.horizontalGradient(listOf(Color(0xFFD2D2D2), Color(0xFFC0C0C0))))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = Color.White, fontFamily = Fonts.archivo, fontSize = 18.sp, letterSpacing = 2.sp)
    }
}

// Original: ButtonPlayPauseAlbumArt (album art with a play/pause overlay).
@Composable
fun PlayPauseArt(song: Song?, playing: Boolean, loading: Boolean, size: Dp, onClick: () -> Unit) {
    Box(Modifier.size(size).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        AlbumArt(song, size)
        Box(Modifier.size(size / 2.4f).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
            when {
                loading -> CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(size / 4))
                playing -> Icon(Icons.Filled.Pause, "pause", tint = Color.White)
                else -> Icon(Icons.Filled.PlayArrow, "play", tint = Color.White)
            }
        }
    }
}

// Original: MusicMarqueeView (song title scrolling across the preview).
@Composable
fun MusicMarquee(text: String, modifier: Modifier = Modifier) {
    val t = rememberInfiniteTransition(label = "marquee")
    val x by t.animateFloat(1f, -1f, infiniteRepeatable(tween(6000, easing = LinearEasing), RepeatMode.Restart), label = "x")
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Filled.MusicNote, null, tint = Color.White, modifier = Modifier.size(16.dp))
        Box(Modifier.weight(1f).clip(RoundedCornerShape(2.dp))) {
            Text(
                text,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.graphicsLayer { translationX = x * size.width * 0.6f },
            )
        }
    }
}

// Looping, muted-or-not video, for previews and the feed.
@Composable
fun LoopingVideo(uri: Uri, modifier: Modifier = Modifier, muted: Boolean = false) {
    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            VideoView(ctx).apply {
                setOnPreparedListener { mp: MediaPlayer ->
                    mp.isLooping = true
                    if (muted) mp.setVolume(0f, 0f)
                    start()
                }
                setVideoURI(uri)
            }
        },
        update = { view -> if (view.tag != uri) { view.tag = uri; view.setVideoURI(uri) } },
    )
}

// A still frame of a video with a play badge, for lists (one decoder per
// visible cell would make the feed stutter).
@Composable
fun VideoThumb(file: java.io.File, modifier: Modifier = Modifier) {
    val frame by androidx.compose.runtime.produceState<android.graphics.Bitmap?>(null, file) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            runCatching {
                android.media.MediaMetadataRetriever().use { r ->
                    r.setDataSource(file.path)
                    r.getFrameAtTime(1_500_000, android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                }
            }.getOrNull()
        }
    }
    Box(modifier.background(Palette.brand), contentAlignment = Alignment.Center) {
        frame?.let {
            androidx.compose.foundation.Image(
                it.asImageBitmap(),
                contentDescription = null,
                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
        Box(Modifier.size(56.dp).clip(CircleShape).background(Color(0x99000000)), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.PlayArrow, "play", tint = Color.White, modifier = Modifier.size(32.dp))
        }
    }
}

// Runs `stop` when the calling composable leaves the screen.
@Composable
fun rememberStopOnDispose(stop: () -> Unit) {
    DisposableEffect(Unit) { onDispose { stop() } }
}

@Composable
fun LoadingOverlay(title: String, subtitle: String? = null) {
    Box(Modifier.fillMaxSize().background(Color(0xCC000000)), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = Palette.green)
            Spacer(Modifier.height(16.dp))
            Text(title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            if (subtitle != null) Text(subtitle, color = Color(0xB3FFFFFF), fontSize = 13.sp)
        }
    }
}
