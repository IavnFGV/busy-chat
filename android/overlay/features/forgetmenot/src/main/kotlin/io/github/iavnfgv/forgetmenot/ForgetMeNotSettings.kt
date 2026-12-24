package io.github.iavnfgv.forgetmenot

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import io.element.android.compound.theme.ElementTheme
import io.element.android.compound.tokens.generated.CompoundIcons
import io.element.android.libraries.designsystem.components.list.ListItemContent
import io.element.android.libraries.designsystem.theme.components.IconSource
import io.element.android.libraries.designsystem.theme.components.ListItem
import io.element.android.libraries.designsystem.theme.components.Text

/** Две строки в настройках приложения. */
@Composable
fun ForgetMeNotSettingsItems() {
    val context = LocalContext.current
    val dark = !ElementTheme.isLightTheme
    ListItem(
        content = { Text(stringResource(R.string.forgetmenot_update)) },
        leadingContent = ListItemContent.Icon(IconSource.Vector(CompoundIcons.Download())),
        onClick = { context.open(ForgetMeNotActivity.UPDATE, dark) },
    )
    ListItem(
        content = { Text(stringResource(R.string.forgetmenot_feedback)) },
        leadingContent = ListItemContent.Icon(IconSource.Vector(CompoundIcons.ChatProblem())),
        onClick = { context.open(ForgetMeNotActivity.FEEDBACK, dark) },
    )
}

/** Верх экрана «О программе». Код под AGPL, поэтому ссылка на исходники обязательна. */
@Composable
fun ForgetMeNotAbout() {
    val uriHandler = LocalUriHandler.current
    ListItem(content = { Text(stringResource(R.string.forgetmenot_about)) })
    ListItem(
        content = { Text(stringResource(R.string.forgetmenot_about_source)) },
        onClick = { uriHandler.openUri(ForgetMeNot.REPO_URL) },
    )
}

private fun Context.open(screen: String, dark: Boolean) {
    startActivity(
        Intent(this, ForgetMeNotActivity::class.java)
            .putExtra(ForgetMeNotActivity.SCREEN, screen)
            .putExtra(ForgetMeNotActivity.DARK, dark)
    )
}
