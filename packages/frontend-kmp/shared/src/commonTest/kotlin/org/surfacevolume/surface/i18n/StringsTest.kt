package org.surfacevolume.surface.i18n

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.surfacevolume.core.relativeTime
import org.surfacevolume.core.formatDuration

class StringsTest {
    @Test
    fun everyLanguageTranslatesEveryKey() {
        Language.entries.forEach { language ->
            val catalog = catalogs.getValue(language)
            val missing = S.entries.filter { catalog[it].isNullOrBlank() }
            assertTrue(missing.isEmpty(), "$language is missing $missing")
        }
    }

    @Test
    fun placeholdersMatchEnglish() {
        val placeholder = Regex("""(?<!\{)\{\d+}(?!})""")
        Language.entries.forEach { language ->
            S.entries.forEach { key ->
                val expected = placeholder.findAll(EnStrings.getValue(key)).map { it.value }.toSet()
                val actual = placeholder.findAll(catalogs.getValue(language).getValue(key)).map { it.value }.toSet()
                assertEquals(expected, actual, "$language $key")
            }
        }
    }

    @Test
    fun missingTranslationFallsBackToEnglishThenToKeyName() {
        assertEquals(EnStrings.getValue(S.LoginTitle), lookup(emptyMap(), S.LoginTitle))
        assertEquals("Connexion", lookup(FrStrings, S.LoginTitle))
    }

    @Test
    fun argumentsAreSubstituted() {
        assertEquals("Connecter Mastodon", translate(Language.FR, S.ServicesConnectApp, "Mastodon"))
        assertEquals("2 of 3 connected", translate(Language.EN, S.ServicesConnectedCount, 2, 3))
        assertEquals("{{ trigger.statusContent }}", translate(Language.EN, S.BuilderLeftPlaceholder))
    }

    @Test
    fun languageResolvesFromStoredThenSystemThenDefault() {
        assertEquals(Language.FR, Language.resolve("fr", "en-US"))
        assertEquals(Language.FR, Language.resolve(null, "fr-CA"))
        assertEquals(Language.FR, Language.resolve("xx", "fr_FR"))
        assertEquals(Language.CA, Language.resolve("ca", "es-ES"))
        assertEquals(Language.CA, Language.resolve(null, "ca-ES"))
        assertEquals(Language.ES, Language.resolve("es", "en-US"))
        assertEquals(Language.ES, Language.resolve(null, "es_ES"))
        assertEquals(Language.EN, Language.resolve(null, "de-DE"))
        assertEquals(Language.EN, Language.resolve(null, null))
        assertNull(Language.fromCode(""))
    }

    @Test
    fun pluralsFollowEachLanguage() {
        assertEquals("1 workflow", translatePlural(Language.EN, S.SubtitleWorkflowsOne, S.SubtitleWorkflowsOther, 1))
        assertEquals("0 workflows", translatePlural(Language.EN, S.SubtitleWorkflowsOne, S.SubtitleWorkflowsOther, 0))
        assertEquals("0 étape", translatePlural(Language.FR, S.WorkflowsStepOne, S.WorkflowsStepOther, 0))
        assertEquals("2 étapes", translatePlural(Language.FR, S.WorkflowsStepOne, S.WorkflowsStepOther, 2))
    }

    @Test
    fun relativeTimeAndDurationAreLocalised() {
        val now = "2026-11-16T10:00:00Z"
        assertEquals("il y a 5 min", relativeTime("2026-11-16T09:55:00Z", now, relativeTimeWords(Language.FR)))
        assertEquals("hier", relativeTime("2026-11-15T09:00:00Z", now, relativeTimeWords(Language.FR)))
        assertEquals("5 min ago", relativeTime("2026-11-16T09:55:00Z", now, relativeTimeWords(Language.EN)))
        assertEquals("2,0 s", formatDuration(2_000, Language.FR.decimalSeparator))
    }

    @Test
    fun localizedExceptionsRenderInTheReadersLanguage() {
        val error = LocalizedException(S.CommonRequestFailed, 503)
        assertEquals("Request failed (503)", error.message)
        assertEquals("Échec de la requête (503)", error.messageIn(Language.FR, S.CommonLoadFailed))
        assertEquals("boom", Exception("boom").messageIn(Language.FR, S.CommonLoadFailed))
        assertEquals("Impossible de charger les données", Exception().messageIn(Language.FR, S.CommonLoadFailed))
    }
}
