package io.github.iavnfgv.forgetmenot

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import io.element.android.compound.theme.ElementTheme
import io.element.android.compound.theme.Theme

/** Своё окно, а не страница внутри Element: так в его навигации не меняется ничего. Переписки здесь нет. */
class ForgetMeNotActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // Тему человек выбирает внутри приложения, система о ней не знает.
        val theme = if (intent.getBooleanExtra(DARK, false)) Theme.Dark else Theme.Light
        val feedback = intent.getStringExtra(SCREEN) == FEEDBACK
        setContent {
            ElementTheme(theme = theme) {
                if (feedback) FeedbackScreen(onBack = ::finish) else UpdateScreen(onBack = ::finish)
            }
        }
    }

    companion object {
        const val SCREEN = "screen"
        const val DARK = "dark"
        const val UPDATE = "update"
        const val FEEDBACK = "feedback"
    }
}
