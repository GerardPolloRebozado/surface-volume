package org.surfacevolume.core

import kotlin.time.Instant

interface RelativeTimeWords {
    val justNow: String
    fun minutesAgo(minutes: Long): String
    fun hoursAgo(hours: Long): String
    val yesterday: String
    fun daysAgo(days: Long): String
}

object EnglishRelativeTime : RelativeTimeWords {
    override val justNow = "just now"
    override fun minutesAgo(minutes: Long) = "$minutes min ago"
    override fun hoursAgo(hours: Long) = "$hours h ago"
    override val yesterday = "yesterday"
    override fun daysAgo(days: Long) = "$days days ago"
}

fun relativeTime(iso: String, nowIso: String, words: RelativeTimeWords = EnglishRelativeTime): String {
    val then = Instant.parse(iso)
    val now = Instant.parse(nowIso)
    val minutes = (now - then).inWholeMinutes.coerceAtLeast(0)
    if (minutes < 1) return words.justNow
    if (minutes < 60) return words.minutesAgo(minutes)
    val hours = minutes / 60
    if (hours < 24) return words.hoursAgo(hours)
    val days = hours / 24
    return if (days == 1L) words.yesterday else words.daysAgo(days)
}

fun runDurationMillis(run: WorkflowRun): Long? {
    val started = run.startedAt?.let(Instant::parse) ?: return null
    val finished = run.finishedAt?.let(Instant::parse) ?: return null
    return (finished - started).inWholeMilliseconds
}

fun formatDuration(millis: Long?, decimalSeparator: Char = '.'): String {
    if (millis == null) return "—"
    if (millis < 1_000) return "$millis ms"
    val tenths = millis / 100
    return "${tenths / 10}$decimalSeparator${tenths % 10} s"
}
