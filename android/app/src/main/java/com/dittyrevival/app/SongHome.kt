package com.dittyrevival.app

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Original: activity_song_home (HOTTEST / EXPLORE / MY SONGS tabs).
@Composable
fun SongHomeScreen(state: AppState) {
    var tab by remember { mutableIntStateOf(0) }
    var category by remember { mutableStateOf<String?>(null) }
    val pick: (Song) -> Unit = { song ->
        state.draft.song = song
        state.back()
    }
    Column(Modifier.fillMaxSize().background(Color.White)) {
        DittyToolbar("CHOOSE YOUR SONG", onBack = { if (category != null) category = null else state.back() })
        TabRow(
            selectedTabIndex = tab,
            containerColor = Palette.homeBar,
            contentColor = Color.White,
            indicator = { pos -> TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(pos[tab]), color = Color.White) },
        ) {
            listOf("HOTTEST", "EXPLORE", "MY SONGS").forEachIndexed { i, t ->
                Tab(selected = tab == i, onClick = { tab = i; category = null }, text = { Text(t, fontFamily = Fonts.archivo, fontSize = 13.sp) })
            }
        }
        when {
            state.songsError != null && state.songs.isEmpty() -> EmptyNote(state.songsError!!)
            tab == 0 -> SongList(state.songs, state.draft.song, pick)
            tab == 1 && category == null -> CategoryGrid(state.songs) { category = it }
            tab == 1 -> SongList(state.songs.filter { it.category == category }, state.draft.song, pick)
            // Every song in the revival is free, so "my songs" is all of them.
            else -> if (state.songs.isEmpty()) EmptyNote("this is where songs you own will go") else SongList(state.songs, state.draft.song, pick)
        }
    }
}

@Composable
fun SongList(songs: List<Song>, selected: Song?, onPick: (Song) -> Unit) {
    LazyColumn(Modifier.fillMaxSize()) {
        items(songs, key = { it.id }) { song ->
            SongCell(song, song.id == selected?.id) { onPick(song) }
            HorizontalDivider(color = Palette.divider)
        }
    }
}

// Original: list_item_song_cell_01 (art, title, "As made famous by", FREE).
@Composable
fun SongCell(song: Song, selected: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(if (selected) Color(0x26FE4663) else Color.White)
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AlbumArt(song, 64.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(song.title, color = Palette.text, fontFamily = Fonts.archivo, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (song.artist.isNotBlank()) Text("As made famous by ${song.artist}", color = Palette.textSecondary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Box(
            Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(Palette.accent)
                .padding(horizontal = 14.dp, vertical = 6.dp),
        ) { Text("FREE", color = Color.White, fontFamily = Fonts.archivo, fontSize = 12.sp) }
    }
}

// Original: fragment_song_home_explore (category tiles).
@Composable
fun CategoryGrid(songs: List<Song>, onPick: (String) -> Unit) {
    val cats = songs.groupBy { it.category }
    LazyVerticalGrid(
        GridCells.Fixed(2),
        contentPadding = PaddingValues(10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        items(cats.keys.sorted()) { cat ->
            val colors = moodColors(cats[cat]!!.first().mood)
            Box(
                Modifier
                    .aspectRatio(1.4f)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Brush.linearGradient(colors))
                    .clickable { onPick(cat) }
                    .padding(12.dp),
                contentAlignment = Alignment.BottomStart,
            ) {
                Column {
                    Text(cat.uppercase(), color = Color.White, fontFamily = Fonts.bebas, fontSize = 30.sp)
                    Text("${cats[cat]!!.size} songs", color = Color(0xDEFFFFFF), fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
fun EmptyNote(text: String) {
    Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Text(text, color = Palette.textSecondary, fontSize = 15.sp)
    }
}
