package io.github.iavnfgv.forgetmenot

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.element.android.compound.theme.ElementTheme
import io.element.android.libraries.designsystem.components.preferences.PreferencePage
import io.element.android.libraries.designsystem.theme.components.Button
import io.element.android.libraries.designsystem.theme.components.ListItem
import io.element.android.libraries.designsystem.theme.components.OutlinedButton
import io.element.android.libraries.designsystem.theme.components.Text
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONException
import java.io.IOException

private sealed interface Check {
    data object Running : Check
    data object Failed : Check
    data class Done(val newer: List<Release>) : Check
}

@Composable
internal fun UpdateScreen(onBack: () -> Unit) {
    var attempt by remember { mutableIntStateOf(0) }
    var check by remember { mutableStateOf<Check>(Check.Running) }
    LaunchedEffect(attempt) {
        check = Check.Running
        check = withContext(Dispatchers.IO) {
            try {
                Check.Done(Releases.newerThan(BuildConfig.BUILD))
            } catch (_: IOException) {
                Check.Failed
            } catch (_: JSONException) {
                Check.Failed
            }
        }
    }
    PreferencePage(title = stringResource(R.string.forgetmenot_update), onBackClick = onBack) {
        ListItem(
            content = { Text(stringResource(R.string.forgetmenot_update_installed)) },
            supportingContent = {
                val version = stringResource(R.string.forgetmenot_update_version, BuildConfig.VERSION, BuildConfig.BUILD)
                Text(if (BuildConfig.TEST_BUILD) version + "\n" + stringResource(R.string.forgetmenot_update_test_build) else version)
            },
        )
        when (val result = check) {
            Check.Running -> Note(stringResource(R.string.forgetmenot_update_checking))
            Check.Failed -> {
                Note(stringResource(R.string.forgetmenot_update_failed))
                Again { attempt++ }
            }
            is Check.Done -> if (result.newer.isEmpty()) {
                Note(stringResource(R.string.forgetmenot_update_none))
                Again { attempt++ }
            } else {
                Available(result.newer)
            }
        }
    }
}

@Composable
private fun Available(newer: List<Release>) {
    val uriHandler = LocalUriHandler.current
    val latest = newer.first()
    Text(
        text = stringResource(R.string.forgetmenot_update_available, latest.version, latest.build),
        style = ElementTheme.typography.fontHeadingSmMedium,
        modifier = Modifier.padding(16.dp),
    )
    // Человек мог пропустить несколько выпусков: показываем всё, что изменилось с его версии.
    newer.forEach { release -> if (release.notes.isNotEmpty()) Note(release.notes) }
    Button(
        text = stringResource(R.string.forgetmenot_update_download),
        onClick = { uriHandler.openUri(latest.apkUrl) },
        modifier = Modifier.fillMaxWidth().padding(16.dp),
    )
    Note(stringResource(R.string.forgetmenot_update_how))
}

@Composable
private fun Again(onClick: () -> Unit) = OutlinedButton(
    text = stringResource(R.string.forgetmenot_update_again),
    onClick = onClick,
    modifier = Modifier.fillMaxWidth().padding(16.dp),
)

@Composable
internal fun Note(text: String) = Text(
    text = text,
    style = ElementTheme.typography.fontBodyMdRegular,
    color = ElementTheme.colors.textSecondary,
    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
)
