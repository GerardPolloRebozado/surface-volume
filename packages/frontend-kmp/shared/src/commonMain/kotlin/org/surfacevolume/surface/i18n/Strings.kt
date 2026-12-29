package org.surfacevolume.surface.i18n

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import org.surfacevolume.core.RelativeTimeWords

internal val catalogs: Map<Language, Map<S, String>> = mapOf(
    Language.EN to EnStrings,
    Language.FR to FrStrings,
    Language.CA to CaStrings,
    Language.ES to EsStrings,
)

internal fun lookup(catalog: Map<S, String>, key: S): String =
    catalog[key] ?: EnStrings[key] ?: key.name

internal fun fill(template: String, args: Array<out Any>): String =
    args.foldIndexed(template) { index, text, arg -> text.replace("{$index}", arg.toString()) }

fun translate(language: Language, key: S, vararg args: Any): String =
    fill(lookup(catalogs[language].orEmpty(), key), args)

fun translatePlural(language: Language, one: S, other: S, count: Long): String =
    translate(language, if (language.isSingular(count)) one else other, count)

fun relativeTimeWords(language: Language): RelativeTimeWords = object : RelativeTimeWords {
    override val justNow = translate(language, S.TimeJustNow)
    override fun minutesAgo(minutes: Long) = translate(language, S.TimeMinutesAgo, minutes)
    override fun hoursAgo(hours: Long) = translate(language, S.TimeHoursAgo, hours)
    override val yesterday = translate(language, S.TimeYesterday)
    override fun daysAgo(days: Long) = translate(language, S.TimeDaysAgo, days)
}

val LocalLanguage = staticCompositionLocalOf { Language.Default }

@Composable
@ReadOnlyComposable
fun t(key: S, vararg args: Any): String = translate(LocalLanguage.current, key, *args)

@Composable
@ReadOnlyComposable
fun tPlural(one: S, other: S, count: Int): String =
    translatePlural(LocalLanguage.current, one, other, count.toLong())

class LocalizedException(val key: S, vararg val args: Any) :
    Exception(translate(Language.Default, key, *args))

fun Throwable.messageIn(language: Language, fallback: S): String = when (this) {
    is LocalizedException -> translate(language, key, *args)
    else -> message?.takeIf { it.isNotBlank() } ?: translate(language, fallback)
}
