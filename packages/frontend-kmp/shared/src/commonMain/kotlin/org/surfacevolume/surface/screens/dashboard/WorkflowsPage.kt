package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.BarChart
import org.surfacevolume.surface.components.Banner
import org.surfacevolume.surface.components.BannerTone
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.IconButton
import org.surfacevolume.surface.components.ListRow
import org.surfacevolume.surface.components.Page
import org.surfacevolume.surface.components.Pill
import org.surfacevolume.surface.components.PillTone
import org.surfacevolume.surface.components.SectionHeader
import org.surfacevolume.surface.components.Segmented
import org.surfacevolume.surface.components.ServiceIcon
import org.surfacevolume.surface.components.Stat
import org.surfacevolume.surface.components.Switch
import org.surfacevolume.surface.components.TextField
import org.surfacevolume.surface.components.TextLink
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.i18n.tPlural

internal enum class WorkflowFilter(val label: S) {
    All(S.FilterAll),
    On(S.FilterOn),
    Off(S.FilterOff),
    Attention(S.FilterAttention),
}

@Composable
internal fun WorkflowsPage(
    name: String,
    workflows: List<Workflow>,
    runs: List<Run>,
    query: String,
    onQueryChange: (String) -> Unit,
    filter: WorkflowFilter,
    onFilterChange: (WorkflowFilter) -> Unit,
    onToggle: (String, Boolean) -> Unit,
    onRun: (Workflow) -> Unit,
    onCreate: () -> Unit,
    onOpen: (Workflow) -> Unit,
    onOpenRuns: () -> Unit,
    onUseTemplate: (Template) -> Unit,
    error: String? = null,
) {
    val colors = LocalAppColors.current
    Page {
        error?.let { message ->
            Banner(
                tone = BannerTone.Warn,
                title = t(S.CommonLoadFailed),
                body = message,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
            )
        }
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val wide = maxWidth >= 760.dp
            if (wide) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Greeting(name = name, workflows = workflows, modifier = Modifier.weight(1f))
                    SearchField(query = query, onQueryChange = onQueryChange, modifier = Modifier.width(230.dp))
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Greeting(name = name, workflows = workflows)
                    SearchField(query = query, onQueryChange = onQueryChange, modifier = Modifier.fillMaxWidth())
                }
            }
        }

        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            if (maxWidth >= 860.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    SuccessCard(modifier = Modifier.weight(2f).fillMaxHeight(), fillHeight = true, onOpenRuns = onOpenRuns)
                    ActivityCard(runs = runs, modifier = Modifier.weight(1f).fillMaxHeight(), onOpenRuns = onOpenRuns)
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    SuccessCard(onOpenRuns = onOpenRuns)
                    ActivityCard(runs = runs, onOpenRuns = onOpenRuns)
                }
            }
        }

        WorkflowListCard(
            workflows = workflows,
            query = query,
            filter = filter,
            onFilterChange = onFilterChange,
            onToggle = onToggle,
            onRun = onRun,
            onCreate = onCreate,
            onOpen = onOpen,
        )

        TemplatesSection(onUse = onUseTemplate)
    }
}

@Composable
private fun Greeting(
    name: String,
    workflows: List<Workflow>,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(
            text = t(S.WorkflowsGreeting, name),
            color = colors.ink,
            fontSize = 26.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.5).sp,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = tPlural(S.SubtitleWorkflowsOne, S.SubtitleWorkflowsOther, workflows.size),
            color = colors.mute,
            fontSize = 13.5.sp,
        )
    }
}

@Composable
private fun SearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    TextField(
        value = query,
        onValueChange = onQueryChange,
        placeholder = t(S.WorkflowsSearch),
        label = t(S.WorkflowsSearch),
        modifier = modifier,
    )
}

@Composable
private fun SuccessCard(modifier: Modifier = Modifier, fillHeight: Boolean = false, onOpenRuns: () -> Unit) {
    val colors = LocalAppColors.current
    Card(modifier = modifier, contentPadding = 16.dp, contentSpacing = 12.dp) {
        SectionHeader(
            title = t(S.WorkflowsSuccessRate),
            caption = t(S.WorkflowsLast14Days),
            trailing = { TextLink(text = t(S.WorkflowsViewRuns), onClick = onOpenRuns, fontSize = 12.sp) },
        )
        Stat(
            value = "0",
            unit = "%",
            label = t(S.WorkflowsRunsSucceeded),
            delta = null,
            deltaTone = PillTone.Ok,
        )
        if (fillHeight) {
            BarChart(
                values = emptyList(),
                modifier = Modifier.weight(1f),
                height = null,
                contentDescription = t(S.WorkflowsChartDescription),
            )
        } else {
            BarChart(
                values = emptyList(),
                height = 88.dp,
                contentDescription = t(S.WorkflowsChartDescription),
            )
        }
        TopRule()
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            CountLabel(value = "0", label = t(S.WorkflowsRunsThisWeek), color = colors.ink)
            CountLabel(value = "0", label = t(S.WorkflowsFailed), color = colors.bad)
            Spacer(modifier = Modifier.weight(1f))
            Text(text = "", color = colors.faint, fontSize = 11.sp)
        }
    }
}

@Composable
private fun CountLabel(value: String, label: String, color: Color) {
    val colors = LocalAppColors.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(text = value, color = color, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        Text(text = label, color = colors.mute, fontSize = 12.sp)
    }
}

@Composable
private fun ActivityCard(runs: List<Run>, modifier: Modifier = Modifier, onOpenRuns: () -> Unit) {
    val colors = LocalAppColors.current
    Card(modifier = modifier, contentPadding = 16.dp, contentSpacing = 6.dp) {
        SectionHeader(
            title = t(S.WorkflowsActivity),
            trailing = { TextLink(text = t(S.WorkflowsViewAll), onClick = onOpenRuns, fontSize = 12.sp) },
        )
        Column {
            runs.take(5).forEach { run ->
                ListRow(
                    leading = { ServiceIcon(icon = run.service.icon, tint = run.service.tint, size = 22.dp) },
                    content = {
                        Text(
                            text = run.workflow,
                            color = colors.ink,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(text = run.whenLabel, color = colors.mute, fontSize = 10.5.sp)
                    },
                    trailing = {
                        val statusLabel = if (run.ok) t(S.StatusSucceeded) else t(S.StatusFailed)
                        Icon(
                            icon = if (run.ok) AppIcon.Check else AppIcon.X,
                            size = 14.dp,
                            tint = if (run.ok) colors.ok else colors.bad,
                            strokeWidth = 2.dp,
                            modifier = Modifier.semantics {
                                contentDescription = statusLabel
                            },
                        )
                    },
                )
            }
        }
    }
}

@Composable
private fun WorkflowListCard(
    workflows: List<Workflow>,
    query: String,
    filter: WorkflowFilter,
    onFilterChange: (WorkflowFilter) -> Unit,
    onToggle: (String, Boolean) -> Unit,
    onRun: (Workflow) -> Unit,
    onCreate: () -> Unit,
    onOpen: (Workflow) -> Unit,
) {
    val colors = LocalAppColors.current
    val needle = query.trim().lowercase()
    val visible = workflows.filter { workflow ->
        val matchesFilter = when (filter) {
            WorkflowFilter.All -> true
            WorkflowFilter.On -> workflow.enabled && !workflow.draft
            WorkflowFilter.Off -> !workflow.enabled
            WorkflowFilter.Attention ->
                workflow.status == WorkflowStatus.NeedsAttention || workflow.draft
        }
        val matchesQuery = needle.isEmpty() ||
            workflow.name.lowercase().contains(needle) ||
            workflow.intent.lowercase().contains(needle) ||
            workflow.trigger.lowercase().contains(needle)
        matchesFilter && matchesQuery
    }

    Card(contentPadding = 0.dp, contentSpacing = 0.dp) {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = t(S.WorkflowsYours),
                        color = colors.ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Pill(text = "${visible.size}", tone = PillTone.Neutral, fontSize = 10.sp)
                }
                BoxWithConstraints {
                    if (maxWidth >= 430.dp) {
                        Segmented(
                            options = WorkflowFilter.entries.map { it to t(it.label) },
                            selected = filter,
                            onSelect = onFilterChange,
                        )
                    }
                }
                Button(text = t(S.WorkflowsNew), onClick = onCreate, small = true, variant = ButtonVariant.Accent)
            }
            TopRule()
            if (visible.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val noWorkflows = workflows.isEmpty()
                    Text(
                        text = if (noWorkflows) t(S.WorkflowsEmpty) else t(S.WorkflowsNothingMatches),
                        color = colors.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = if (noWorkflows) t(S.WorkflowsEmptyHint) else t(S.WorkflowsTryAnother),
                        color = colors.mute,
                        fontSize = 12.sp,
                    )
                }
            } else {
                visible.forEachIndexed { index, workflow ->
                    if (index > 0) TopRule()
                    WorkflowRow(
                        workflow = workflow,
                        onToggle = { enabled -> onToggle(workflow.id, enabled) },
                        onRun = { onRun(workflow) },
                        onOpen = { onOpen(workflow) },
                    )
                }
            }
        }
    }
}

@Composable
private fun WorkflowRow(
    workflow: Workflow,
    onToggle: (Boolean) -> Unit,
    onRun: () -> Unit,
    onOpen: () -> Unit,
) {
    val colors = LocalAppColors.current
    val stepsLabel = tPlural(S.WorkflowsStepOne, S.WorkflowsStepOther, workflow.steps)
    val servicesLabel = tPlural(S.WorkflowsServiceOne, S.WorkflowsServiceOther, workflow.services.size)
    val neverRun = t(S.WorkflowsNeverRun)
    val lastFailed = t(S.WorkflowsLastFailed)
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        val compact = maxWidth < 560.dp
        ListRow(
            modifier = Modifier.padding(horizontal = 4.dp),
            onClick = onOpen,
            leading = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    workflow.services.take(if (compact) 2 else 3).forEach { service ->
                        ServiceIcon(icon = service.icon, tint = service.tint, size = 20.dp)
                    }
                }
            },
            content = {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = workflow.name,
                        modifier = Modifier.weight(1f, fill = false),
                        color = colors.ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (workflow.status != WorkflowStatus.Active) {
                        Pill(
                            text = t(workflow.status.label),
                            tone = workflow.status.tone,
                            icon = workflow.status.icon,
                        )
                    }
                }
                Text(
                    text = buildString {
                        append(workflow.trigger)
                        append(" · $stepsLabel")
                        if (compact) {
                            append(" · ${workflow.lastRun ?: neverRun}")
                            if (workflow.lastRun != null && !workflow.lastRunOk) append(" · $lastFailed")
                        } else {
                            append(" · $servicesLabel")
                        }
                    },
                    color = colors.mute,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            },
            trailing = {
                if (!compact) {
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = workflow.lastRun ?: neverRun,
                            color = if (workflow.lastRun == null) colors.faint else colors.ink,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = when {
                                workflow.lastRun == null -> t(S.StatusDraft)
                                workflow.lastRunOk -> t(S.StatusSucceeded)
                                else -> t(S.StatusFailed)
                            },
                            color = if (workflow.lastRun != null && !workflow.lastRunOk) colors.bad else colors.mute,
                            fontSize = 10.sp,
                        )
                    }
                    IconButton(
                        icon = AppIcon.Play,
                        label = t(S.WorkflowsRun, workflow.name),
                        onClick = onRun,
                    )
                }
                Switch(
                    checked = workflow.enabled,
                    onCheckedChange = onToggle,
                    label = if (workflow.enabled) {
                        t(S.WorkflowsDisable, workflow.name)
                    } else {
                        t(S.WorkflowsEnable, workflow.name)
                    },
                )
            },
        )
    }
}

@Composable
private fun TemplatesSection(onUse: (Template) -> Unit) {
    val colors = LocalAppColors.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                text = t(S.WorkflowsTemplatesTitle),
                color = colors.ink,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(text = t(S.WorkflowsTemplatesHint), color = colors.mute, fontSize = 12.sp)
        }
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            if (maxWidth >= 720.dp) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    emptyList<Template>().forEach { template ->
                        TemplateCard(template = template, onUse = onUse, modifier = Modifier.weight(1f))
                    }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    emptyList<Template>().forEach { template ->
                        TemplateCard(
                            template = template,
                            onUse = onUse,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TemplateCard(
    template: Template,
    onUse: (Template) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Card(modifier = modifier, contentPadding = 14.dp, contentSpacing = 8.dp) {
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            template.services.forEach { service ->
                ServiceIcon(icon = service.icon, tint = service.tint, size = 22.dp)
            }
        }
        Text(
            text = template.name,
            color = colors.ink,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = template.body,
            color = colors.mute,
            fontSize = 11.5.sp,
            lineHeight = 16.sp,
        )
        Button(
            text = t(S.TemplatesUse),
            onClick = { onUse(template) },
            variant = ButtonVariant.Quiet,
            small = true,
        )
    }
}
