package io.github.iavnfgv.forgetmenot

object ForgetMeNot {
    const val REPO = "IavnFGV/busy-chat"
    const val REPO_URL = "https://github.com/$REPO"

    /** Адрес чата из сборки. Нет его – человек вводит адрес сам, как в Element X. */
    val homeserver: String? = BuildConfig.HOMESERVER.ifEmpty { null }
}
