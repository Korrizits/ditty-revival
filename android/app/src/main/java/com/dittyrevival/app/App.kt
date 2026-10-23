package com.dittyrevival.app

import android.content.Context
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File

// Screens, in the original's flow: splash -> (onboarding) -> main tabs; the
// big ditty button starts composition -> (song home) -> enhance -> share.
sealed interface Screen {
    data object Splash : Screen
    data object Onboarding : Screen
    data object Main : Screen
    data object SongHome : Screen
    data object Composition : Screen
    data object Enhance : Screen
    data object Share : Screen
    data class Watch(val ditty: Ditty) : Screen
    data object Settings : Screen
}

// One ditty being made: song + message + optional background clip.
class Draft {
    var song by mutableStateOf<Song?>(null)
    var text by mutableStateOf("")
    var background by mutableStateOf<Uri?>(null)
    var backgroundIsGif by mutableStateOf(false)
    var rendered by mutableStateOf<File?>(null)
    fun reset() {
        text = ""
        background = null
        backgroundIsGif = false
        rendered = null
    }
}

class AppState(context: Context) {
    // For work that must outlive the screen that started it (e.g. reloading
    // songs after Settings closes itself).
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    val api = Api(context)
    val store = Store(context)
    val draft = Draft()
    var songs by mutableStateOf<List<Song>>(emptyList())
    var songsError by mutableStateOf<String?>(null)
    var dittys by mutableStateOf(store.all())
    var mainTab by mutableIntStateOf(0)
    var discoverCategory by mutableStateOf<String?>(null)
    private val stack = mutableStateListOf<Screen>(Screen.Splash)
    val screen: Screen get() = stack.last()
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    var onboarded: Boolean
        get() = prefs.getBoolean("onboarded", false)
        set(v) = prefs.edit().putBoolean("onboarded", v).apply()

    fun go(s: Screen) = stack.add(s)
    fun replace(s: Screen) { stack.removeAt(stack.lastIndex); stack.add(s) }
    fun back(): Boolean = if (stack.size > 1) { stack.removeAt(stack.lastIndex); true } else false
    fun home() { stack.clear(); stack.add(Screen.Main); mainTab = 0 }
    fun refreshDittys() { dittys = store.all() }

    // Songs belong to a server: drop the old list so a bad address shows
    // its error instead of stale songs that can't be rendered.
    suspend fun changeServer(url: String) {
        api.baseUrl = url
        songs = emptyList()
        draft.song = null
        loadSongs()
    }

    suspend fun loadSongs() {
        runCatching { api.songs() }
            .onSuccess { songs = it; songsError = null; if (draft.song == null) draft.song = it.firstOrNull { s -> s.id == "textmeback" } ?: it.firstOrNull() }
            .onFailure { songsError = "Can't reach the server at ${api.baseUrl}" }
    }
}

@Composable
fun DittyApp() {
    val context = LocalContext.current
    val state = remember { AppState(context) }
    LaunchedEffect(Unit) { state.loadSongs() }
    BackHandler(enabled = state.screen != Screen.Main && state.screen != Screen.Splash) { state.back() }

    DittyTheme {
        when (val s = state.screen) {
            Screen.Splash -> SplashScreen { if (state.onboarded) state.replace(Screen.Main) else state.replace(Screen.Onboarding) }
            Screen.Onboarding -> OnboardingScreen { state.onboarded = true; state.replace(Screen.Main) }
            Screen.Main -> MainScreen(state)
            Screen.SongHome -> SongHomeScreen(state)
            Screen.Composition -> CompositionScreen(state)
            Screen.Enhance -> EnhanceScreen(state)
            Screen.Share -> ShareScreen(state)
            is Screen.Watch -> WatchScreen(state, s.ditty)
            Screen.Settings -> SettingsScreen(state)
        }
    }
}
