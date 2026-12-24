plugins {
    id("io.element.android-compose-library")
}

// Всё, что известно только при сборке, приходит из android/build.sh. В git этих значений нет.
fun env(name: String): String = System.getenv(name).orEmpty()

android {
    namespace = "io.github.iavnfgv.forgetmenot"

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        val fields = mapOf(
            "HOMESERVER" to env("FORGETMENOT_HOMESERVER"),
            "VERSION" to env("FORGETMENOT_VERSION"),
            "COMMIT" to env("FORGETMENOT_COMMIT"),
            "REPORT_URL" to env("FORGETMENOT_REPORT_URL"),
            "REPORT_TOKEN" to env("FORGETMENOT_REPORT_TOKEN"),
        )
        fields.forEach { (name, value) ->
            require(value.none { it == '"' || it == '\\' || it.isWhitespace() }) { "FORGETMENOT_$name: лишний символ" }
            buildConfigField("String", name, "\"$value\"")
        }
        buildConfigField("int", "BUILD", env("FORGETMENOT_BUILD").ifEmpty { "0" })
        buildConfigField("boolean", "TEST_BUILD", env("FORGETMENOT_KEYSTORE").isEmpty().toString())
    }
}

dependencies {
    implementation(projects.libraries.compound)
    implementation(projects.libraries.designsystem)
}
