package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.DeadLetterEntry
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.ListRow
import org.surfacevolume.surface.components.Page
import org.surfacevolume.surface.components.Pill
import org.surfacevolume.surface.components.PillTone
import org.surfacevolume.surface.components.Segmented
import org.surfacevolume.surface.components.ServiceIcon
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.i18n.tPlural

@Composable
internal fun RunsPage(
    runs: List<Run>,
    deadLetters: List<DeadLetterEntry> = emptyList(),
    replayingId: String? = null,
    replayNotice: String? = null,
    onReplay: (String) -> Unit = {},
) {
    var onlyFailed by remember { mutableStateOf(false) }
    val visible = if (onlyFailed) runs.filter { !it.ok } else runs
    Page {
        RunsSummary(runs)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = t(S.RunsRecent),
                color = LocalAppColors.current.ink,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            Segmented(
                options = listOf(false to t(S.RunsFilterAll), true to t(S.RunsFilterFailed)),
                selected = onlyFailed,
                onSelect = { onlyFailed = it },
            )
        }
        Card(contentPadding = 8.dp, contentSpacing = 0.dp) {
            if (visible.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = if (onlyFailed) t(S.RunsNoFailed) else t(S.RunsEmpty),
                        color = LocalAppColors.current.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = if (onlyFailed) t(S.RunsNoFailedHint) else t(S.RunsEmptyHint),
                        color = LocalAppColors.current.mute,
                        fontSize = 12.sp,
                    )
                }
            } else {
                visible.forEachIndexed { index, run ->
                    if (index > 0) TopRule()
                    ListRow(
                        leading = { ServiceIcon(icon = run.service.icon, tint = run.service.tint, size = 26.dp) },
                        content = {
                            Text(
                                text = run.workflow,
                                color = LocalAppColors.current.ink,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = "${run.whenLabel} · ${run.duration}",
                                color = LocalAppColors.current.mute,
                                fontSize = 11.5.sp,
                            )
                        },
                        trailing = {
                            Pill(
                                text = if (run.ok) t(S.StatusSucceeded) else t(S.StatusFailed),
                                tone = if (run.ok) PillTone.Ok else PillTone.Bad,
                                icon = if (run.ok) AppIcon.Check else AppIcon.X,
                            )
                        },
                    )
                }
            }
        }
        DeadLetterSection(
            deadLetters = deadLetters,
            replayingId = replayingId,
            replayNotice = replayNotice,
            onReplay = onReplay,
        )
    }
}

@Composable
private fun DeadLetterSection(
    deadLetters: List<DeadLetterEntry>,
    replayingId: String?,
    replayNotice: String?,
    onReplay: (String) -> Unit,
) {
    val colors = LocalAppColors.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = t(S.RunsDeadLetters),
            color = colors.ink,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        Text(text = "${deadLetters.size}", color = colors.mute, fontSize = 12.sp)
    }
    if (replayNotice != null) {
        Text(
            text = replayNotice,
            color = colors.mute,
            fontSize = 12.sp,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    Card(contentPadding = 8.dp, contentSpacing = 0.dp) {
        if (deadLetters.isEmpty()) {
            Text(
                text = t(S.RunsDeadLettersEmpty),
                color = colors.mute,
                fontSize = 12.sp,
                modifier = Modifier.fillMaxWidth().padding(24.dp),
            )
        } else {
            deadLetters.forEachIndexed { index, entry ->
                if (index > 0) TopRule()
                ListRow(
                    content = {
                        Text(
                            text = "${entry.workflowName} · ${entry.nodeId}",
                            color = colors.ink,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = listOfNotNull(
                                tPlural(S.RunsDeadLetterAttemptsOne, S.RunsDeadLetterAttemptsOther, entry.attempts),
                                entry.errorKind,
                            ).joinToString(" · "),
                            color = colors.mute,
                            fontSize = 11.5.sp,
                        )
                        entry.errorMessage?.let {
                            Text(text = it, color = colors.bad, fontSize = 11.5.sp, maxLines = 2)
                        }
                    },
                    trailing = {
                        when (entry.status) {
                            "dead" -> Button(
                                text = if (replayingId == entry.id) t(S.RunsReplaying) else t(S.RunsReplay),
                                onClick = { onReplay(entry.id) },
                                variant = ButtonVariant.Accent,
                                small = true,
                                enabled = replayingId == null,
                            )
                            "replaying" -> Pill(text = t(S.RunsDeadLetterStatusReplaying), tone = PillTone.Warn)
                            else -> Pill(text = t(S.RunsDeadLetterStatusReplayed), tone = PillTone.Ok)
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun RunsSummary(runs: List<Run>) {
    val colors = LocalAppColors.current
    val succeeded = runs.count { it.ok }
    val failed = runs.size - succeeded
    val rate = if (runs.isEmpty()) "0%" else "${(succeeded * 100) / runs.size}%"
    Card(contentPadding = 18.dp, contentSpacing = 0.dp) {
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val stats = listOf(
                Triple("${runs.size}", t(S.RunsCount), colors.ink),
                Triple(rate, t(S.RunsSuccessRate), colors.ink),
                Triple("$failed", t(S.RunsFailed), colors.bad),
                Triple("—", t(S.RunsAverage), colors.ink),
            )
            if (maxWidth >= 520.dp) {
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    stats.forEach { (value, label, tint) ->
                        SummaryStat(value = value, label = label, tint = tint, modifier = Modifier.weight(1f))
                    }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    stats.chunked(2).forEach { row ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(24.dp),
                        ) {
                            row.forEach { (value, label, tint) ->
                                SummaryStat(
                                    value = value,
                                    label = label,
                                    tint = tint,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            if (row.size == 1) Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryStat(
    value: String,
    label: String,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(
            text = value,
            color = tint,
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.3).sp,
        )
        Text(text = label, color = colors.mute, fontSize = 11.5.sp, maxLines = 1)
    }
}
