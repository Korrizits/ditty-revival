package com.dittyrevival.app

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

// Original bottom bar: Home, Discover, [ditty button], Activity, My Profile.
@Composable
fun MainScreen(state: AppState) {
    // Kept in AppState: Main leaves composition while another screen is on
    // top, so local state would reset to Home on the way back.
    var tab by state::mainTab
    Column(Modifier.fillMaxSize().background(Color.White)) {
        Box(Modifier.weight(1f)) {
            when (tab) {
                0 -> HomeTab(state)
                1 -> DiscoverTab(state)
                3 -> ActivityTab()
                else -> ProfileTab(state)
            }
        }
        HorizontalDivider(color = Palette.divider)
        Row(Modifier.fillMaxWidth().height(60.dp).background(Color.White), verticalAlignment = Alignment.CenterVertically) {
            BarItem(Icons.Filled.Home, "Home", tab == 0, Modifier.weight(1f)) { tab = 0 }
            BarItem(Icons.Filled.Search, "Discover", tab == 1, Modifier.weight(1f)) { tab = 1 }
            // The big ditty button starts a new ditty.
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                Box(
                    Modifier
                        .offset(y = (-10).dp)
                        .size(62.dp)
                        .clip(CircleShape)
                        .background(Palette.brand)
                        .clickable { state.draft.reset(); state.go(Screen.Composition) },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Filled.MusicNote, "new ditty", tint = Color.White, modifier = Modifier.size(32.dp)) }
            }
            BarItem(Icons.Filled.Notifications, "Activity", tab == 3, Modifier.weight(1f)) { tab = 3 }
            BarItem(Icons.Filled.Person, "My Profile", tab == 4, Modifier.weight(1f)) { tab = 4 }
        }
    }
}

@Composable
private fun BarItem(icon: ImageVector, label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val color = if (selected) Palette.accent else Color(0xFF8E8E8E)
    Column(modifier.clickable(onClick = onClick).padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, label, tint = color)
        Text(label, color = color, fontSize = 10.sp)
    }
}

// Original: fragment_main_feed. Without Zya's social servers the feed shows
// your own posted dittys.
@Composable
private fun HomeTab(state: AppState) {
    Column(Modifier.fillMaxSize()) {
        DittyToolbar("Home")
        val posts = state.dittys.filter { !it.isPrivate }
        if (posts.isEmpty()) {
            EmptyFeed { state.draft.reset(); state.go(Screen.Composition) }
        } else {
            LazyColumn(Modifier.fillMaxSize().background(Palette.cellBg)) {
                items(posts, key = { it.id }) { d -> VideoCell(state, d) }
            }
        }
    }
}

// Original: view_empty_feed / view_main_feed_header card.
@Composable
private fun EmptyFeed(onCreate: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Palette.cellBg).padding(24.dp), contentAlignment = Alignment.Center) {
        Column(
            Modifier.clip(RoundedCornerShape(8.dp)).background(Color.White).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("You text. It sings!", fontFamily = Fonts.archivo, fontSize = 20.sp, color = Palette.text)
            Spacer(Modifier.height(6.dp))
            Text("Make every message a hit.", color = Palette.textSecondary, fontSize = 14.sp)
            Spacer(Modifier.height(16.dp))
            Box(
                Modifier.clip(RoundedCornerShape(22.dp)).background(Palette.brandHorizontal).clickable(onClick = onCreate).padding(horizontal = 26.dp, vertical = 12.dp),
            ) { Text("MAKE A DITTY", color = Color.White, fontFamily = Fonts.archivo, fontSize = 14.sp) }
        }
    }
}

// Original: list_item_video_cell (header, video, footer with counts).
@Composable
private fun VideoCell(state: AppState, d: Ditty) {
    val context = LocalContext.current
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).background(Color.White)) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(CircleShape).background(Palette.profile), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Person, null, tint = Color.White)
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("you", fontFamily = Fonts.archivo, fontSize = 14.sp, color = Palette.text)
                Text(DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(d.createdAt)), fontSize = 12.sp, color = Palette.textSecondary)
            }
        }
        VideoThumb(d.file(context), Modifier.fillMaxWidth().aspectRatio(1f).clickable { state.go(Screen.Watch(d)) })
        Column(Modifier.padding(12.dp)) {
            if (d.caption.isNotBlank()) Text(d.caption, fontSize = 14.sp, color = Palette.text)
            Text("♪ ${d.songTitle}", fontSize = 13.sp, color = Palette.accent)
        }
    }
}

// Original Discover searched people and hashtags; here it browses songs.
@Composable
private fun DiscoverTab(state: AppState) {
    var category by state::discoverCategory
    val start: (Song) -> Unit = { s -> state.draft.reset(); state.draft.song = s; state.go(Screen.Composition) }
    Column(Modifier.fillMaxSize()) {
        DittyToolbar(category ?: "Discover", onBack = if (category != null) ({ category = null }) else null)
        when {
            state.songsError != null && state.songs.isEmpty() -> RetryNote(state)
            category == null -> CategoryGrid(state.songs) { category = it }
            else -> SongList(state.songs.filter { it.category == category }, null, start)
        }
    }
}

@Composable
private fun RetryNote(state: AppState) {
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Text(state.songsError ?: "", color = Palette.textSecondary, textAlign = TextAlign.Center)
        Spacer(Modifier.height(12.dp))
        Text("TRY AGAIN", color = Palette.accent, fontFamily = Fonts.archivo, modifier = Modifier.clickable { scope.launch { state.loadSongs() } }.padding(8.dp))
        Text("server settings", color = Palette.textSecondary, fontSize = 13.sp, modifier = Modifier.clickable { state.go(Screen.Settings) }.padding(8.dp))
    }
}

@Composable
private fun ActivityTab() {
    Column(Modifier.fillMaxSize()) {
        DittyToolbar("Activity", color = Palette.activityBar)
        EmptyNote("no activity yet")
    }
}

// Original: fragment_profile_home (POSTS / PRIVATE / LIKED tabs, grid).
@Composable
private fun ProfileTab(state: AppState) {
    var tab by remember { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        DittyToolbar("My Profile", color = Palette.profile) {
            IconButton(onClick = { state.go(Screen.Settings) }) { Icon(Icons.Filled.Settings, "settings", tint = Color.White) }
        }
        Column(Modifier.fillMaxWidth().background(Palette.profile).padding(bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(72.dp).clip(CircleShape).background(Color.White).border(2.dp, Color.White, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Person, null, tint = Palette.profile, modifier = Modifier.size(44.dp))
            }
            Text("you", color = Color.White, fontFamily = Fonts.archivo, fontSize = 18.sp, modifier = Modifier.padding(top = 6.dp))
            Text("${state.dittys.count { !it.isPrivate }} posts · ${state.dittys.count { it.isPrivate }} private", color = Color(0xDEFFFFFF), fontSize = 13.sp)
        }
        TabRow(
            selectedTabIndex = tab,
            containerColor = Color.White,
            contentColor = Palette.profile,
            indicator = { pos -> TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(pos[tab]), color = Palette.profile) },
        ) {
            listOf("POSTS", "PRIVATE", "LIKED").forEachIndexed { i, t ->
                Tab(selected = tab == i, onClick = { tab = i }, text = { Text(t, fontFamily = Fonts.archivo, fontSize = 13.sp) })
            }
        }
        val shown = when (tab) {
            0 -> state.dittys.filter { !it.isPrivate }
            1 -> state.dittys.filter { it.isPrivate }
            else -> emptyList()
        }
        if (shown.isEmpty()) {
            EmptyNote(if (tab == 2) "no likes yet" else "this user hasn’t posted any dittys yet")
        } else {
            LazyVerticalGrid(GridCells.Fixed(3), contentPadding = PaddingValues(2.dp), modifier = Modifier.fillMaxSize()) {
                items(shown, key = { it.id }) { d ->
                    Box(
                        Modifier.padding(2.dp).aspectRatio(1f).background(Palette.brand).clickable { state.go(Screen.Watch(d)) }.padding(6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(d.text.uppercase(), color = Color.White, fontFamily = Fonts.bebas, fontSize = 18.sp, textAlign = TextAlign.Center, maxLines = 4, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(state: AppState) {
    val scope = rememberCoroutineScope()
    var url by remember { mutableStateOf(state.api.baseUrl) }
    Column(Modifier.fillMaxSize().background(Color.White)) {
        DittyToolbar("Settings", color = Palette.profile, onBack = { state.back() })
        Column(Modifier.padding(16.dp)) {
            Text("Server address", fontFamily = Fonts.archivo, color = Palette.text)
            Text("10.0.2.2 is your PC from the emulator; on a phone use the PC's Wi-Fi address.", fontSize = 12.sp, color = Palette.textSecondary)
            Spacer(Modifier.height(8.dp))
            BasicTextField(
                value = url,
                onValueChange = { url = it },
                singleLine = true,
                textStyle = TextStyle(fontSize = 16.sp, color = Palette.text),
                cursorBrush = SolidColor(Palette.accent),
                modifier = Modifier.fillMaxWidth().border(1.dp, Palette.divider, RoundedCornerShape(6.dp)).padding(12.dp),
            )
            Spacer(Modifier.height(16.dp))
            NextButton(label = "SAVE") {
                // App scope: this screen closes right away and would cancel its own.
                state.scope.launch { state.changeServer(url) }
                state.back()
            }
            Spacer(Modifier.height(12.dp))
            Text(state.songsError ?: "Connected: ${state.songs.size} songs", fontSize = 13.sp, color = if (state.songsError != null) Palette.red else Palette.success)
        }
    }
}
