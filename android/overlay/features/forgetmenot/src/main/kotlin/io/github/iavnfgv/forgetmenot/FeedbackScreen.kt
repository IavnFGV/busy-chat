package io.github.iavnfgv.forgetmenot

import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.element.android.compound.theme.ElementTheme
import io.element.android.libraries.designsystem.components.list.RadioButtonListItem
import io.element.android.libraries.designsystem.components.preferences.PreferencePage
import io.element.android.libraries.designsystem.theme.components.Button
import io.element.android.libraries.designsystem.theme.components.OutlinedButton
import io.element.android.libraries.designsystem.theme.components.Text
import io.element.android.libraries.designsystem.theme.components.TextButton
import io.element.android.libraries.designsystem.theme.components.TextField
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

private sealed interface Sending {
    data object Writing : Sending
    data object Running : Sending
    data object Sent : Sending
    data class Failed(val reason: Reason, val code: Int = 0) : Sending
}

private enum class Reason { Unsent, Unavailable, Offline, Later, Refused }

@Composable
internal fun FeedbackScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // Архив лежит на диске, пока его не примут, не сохранят или не удалят.
    val archive = remember { File(context.filesDir, "forgetmenot/report.zip") }
    var sending by remember { mutableStateOf<Sending>(if (archive.exists()) Sending.Failed(Reason.Unsent) else Sending.Writing) }
    var bug by rememberSaveable { mutableStateOf(true) }
    val description = rememberTextFieldState()
    val contact = rememberTextFieldState()

    // Повтор шлёт тот же файл байт в байт: по нему хаб узнаёт, что отзыв уже был.
    fun sendArchive() {
        sending = Sending.Running
        scope.launch { sending = withContext(Dispatchers.IO) { deliver(archive) } }
    }

    PreferencePage(title = stringResource(R.string.forgetmenot_feedback), onBackClick = onBack) {
        when (val state = sending) {
            Sending.Sent -> {
                Note(stringResource(R.string.forgetmenot_feedback_sent))
                Wide { OutlinedButton(stringResource(R.string.forgetmenot_feedback_more), { sending = Sending.Writing }, it) }
            }
            is Sending.Failed -> Unsent(
                state = state,
                archive = archive,
                onRetry = ::sendArchive,
                onDelete = {
                    archive.delete()
                    sending = Sending.Writing
                },
            )
            Sending.Writing, Sending.Running -> {
                // Время в отчёте меняется вместе с текстом: на экране всегда то, что уйдёт.
                val report = remember(bug, description.text.toString(), contact.text.toString()) {
                    report(context, bug, description, contact)
                }
                val editing = state == Sending.Writing
                RadioButtonListItem(stringResource(R.string.forgetmenot_feedback_bug), bug, { bug = true }, enabled = editing)
                RadioButtonListItem(stringResource(R.string.forgetmenot_feedback_idea), !bug, { bug = false }, enabled = editing)
                Wide {
                    TextField(
                        state = description,
                        modifier = it,
                        label = stringResource(R.string.forgetmenot_feedback_text),
                        enabled = editing,
                        lineLimits = TextFieldLineLimits.MultiLine(minHeightInLines = 4),
                    )
                }
                Wide {
                    TextField(
                        state = contact,
                        modifier = it,
                        label = stringResource(R.string.forgetmenot_feedback_contact),
                        enabled = editing,
                        lineLimits = TextFieldLineLimits.SingleLine,
                    )
                }
                Text(
                    text = stringResource(R.string.forgetmenot_feedback_preview),
                    style = ElementTheme.typography.fontBodyMdMedium,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
                Note(stringResource(R.string.forgetmenot_feedback_privacy))
                Note(report.text)
                Wide {
                    Button(
                        text = stringResource(R.string.forgetmenot_feedback_send),
                        onClick = {
                            archive.parentFile?.mkdirs()
                            archive.writeBytes(report.zip())
                            description.clearText()
                            contact.clearText()
                            sendArchive()
                        },
                        modifier = it,
                        enabled = editing && description.text.isNotBlank(),
                        showProgress = !editing,
                    )
                }
            }
        }
    }
}

@Composable
private fun Unsent(state: Sending.Failed, archive: File, onRetry: () -> Unit, onDelete: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var saved by remember { mutableStateOf<Boolean?>(null) }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
        if (uri != null) scope.launch { saved = withContext(Dispatchers.IO) { copy(context, archive, uri) } }
    }
    val reason = when (state.reason) {
        Reason.Unsent -> stringResource(R.string.forgetmenot_feedback_unsent)
        Reason.Unavailable -> stringResource(R.string.forgetmenot_feedback_unavailable)
        Reason.Offline -> stringResource(R.string.forgetmenot_feedback_offline)
        Reason.Later -> stringResource(R.string.forgetmenot_feedback_later)
        Reason.Refused -> stringResource(R.string.forgetmenot_feedback_refused, state.code)
    }
    Note(stringResource(R.string.forgetmenot_feedback_failed, reason))
    Wide { Button(stringResource(R.string.forgetmenot_feedback_retry), onRetry, it) }
    Wide { OutlinedButton(stringResource(R.string.forgetmenot_feedback_save), { save.launch("forget-me-not-report.zip") }, it) }
    saved?.let { Note(stringResource(if (it) R.string.forgetmenot_feedback_saved else R.string.forgetmenot_feedback_save_failed)) }
    Wide { TextButton(stringResource(R.string.forgetmenot_feedback_delete), onDelete, it, destructive = true) }
}

@Composable
private fun Wide(content: @Composable (Modifier) -> Unit) =
    content(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp))

private fun deliver(archive: File): Sending {
    if (BuildConfig.REPORT_URL.isEmpty() || BuildConfig.REPORT_TOKEN.isEmpty()) return Sending.Failed(Reason.Unavailable)
    return try {
        when (val code = send(archive, BuildConfig.REPORT_URL, BuildConfig.REPORT_TOKEN)) {
            200, 201 -> {
                archive.delete()
                Sending.Sent
            }
            429 -> Sending.Failed(Reason.Later)
            else -> Sending.Failed(Reason.Refused, code)
        }
    } catch (_: IOException) {
        Sending.Failed(Reason.Offline)
    }
}

private fun copy(context: Context, archive: File, uri: Uri): Boolean = try {
    val output = context.contentResolver.openOutputStream(uri)
    output?.use { out -> archive.inputStream().use { it.copyTo(out) } }
    output != null
} catch (_: IOException) {
    false
}

private fun report(context: Context, bug: Boolean, description: TextFieldState, contact: TextFieldState): Report {
    val preferences = context.getSharedPreferences("forgetmenot", Context.MODE_PRIVATE)
    val installationId = preferences.getString("installation_id", null)
        ?: UUID.randomUUID().toString().also { preferences.edit().putString("installation_id", it).apply() }
    return Report.create(
        bug = bug,
        description = description.text.toString(),
        contact = contact.text.toString(),
        createdUtc = Instant.now().truncatedTo(ChronoUnit.SECONDS).toString(),
        installationId = installationId,
        version = BuildConfig.VERSION,
        build = BuildConfig.BUILD,
        commit = BuildConfig.COMMIT,
        platform = mapOf(
            "os" to "Android ${Build.VERSION.RELEASE}",
            "arch" to Build.SUPPORTED_ABIS.firstOrNull().orEmpty(),
            "device" to "${Build.MANUFACTURER} ${Build.MODEL}",
        ),
    )
}
