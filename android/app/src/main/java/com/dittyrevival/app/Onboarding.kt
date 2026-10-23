package com.dittyrevival.app

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

@Composable
fun SplashScreen(onDone: () -> Unit) {
    LaunchedEffect(Unit) {
        delay(1200)
        onDone()
    }
    Box(Modifier.fillMaxSize().background(Palette.brand), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(stringResource(R.string.app_name).lowercase(), color = Color.White, fontFamily = Fonts.script, fontSize = 54.sp)
            Text("you text. it sings!", color = Color(0xDEFFFFFF), fontFamily = Fonts.archivo, fontSize = 14.sp)
        }
    }
}

// Original onboarding page 1: the words pop in one at a time.
@Composable
fun OnboardingScreen(onDone: () -> Unit) {
    val words = listOf("type", "anything", "at all", "and ditty", "sings it")
    var shown by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) {
        while (shown < words.size + 2) {
            delay(550)
            shown++
        }
    }
    Column(Modifier.fillMaxSize().background(Palette.brand)) {
        Column(
            Modifier.weight(1f).padding(horizontal = 32.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            words.forEachIndexed { i, w ->
                AnimatedVisibility(shown > i, enter = fadeIn() + scaleIn(initialScale = 0.6f)) {
                    Text(w, color = Color.White, fontFamily = Fonts.bebas, fontSize = 64.sp, lineHeight = 62.sp)
                }
            }
            Spacer(Modifier.height(16.dp))
            AnimatedVisibility(shown > words.size, enter = fadeIn()) {
                Text("srsly.", color = Color.White, fontFamily = Fonts.script, fontSize = 30.sp)
            }
            AnimatedVisibility(shown > words.size + 1, enter = fadeIn()) {
                Text("stupid.", color = Color.White, fontFamily = Fonts.script, fontSize = 30.sp)
            }
        }
        NextButton(enabled = shown >= words.size, onClick = onDone)
    }
}
