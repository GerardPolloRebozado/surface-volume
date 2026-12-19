package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.CatalogueField
import org.surfacevolume.core.ConnectionResource
import org.surfacevolume.core.ConnectionStatus
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.ButtonVariant
import org.surfacevolume.surface.components.FieldLabel
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.IconButton
import org.surfacevolume.surface.components.Switch
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t

enum class InspectorTab { Configure, Data, Output }

data class PreviewState(val nodeId: String, val text: String, val failed: Boolean)

@Composable
internal fun InspectorContent(
    graph: BuilderGraph,
    node: GraphNode,
    displayName: (GraphNode) -> String,
    apps: List<AppCatalogueEntry>,
    connections: List<ConnectionResource>,
    tab: InspectorTab,
    onTab: (InspectorTab) -> Unit,
    mappingTarget: String?,
    onMappingTarget: (String?) -> Unit,
    preview: PreviewState?,
    onPreview: () -> Unit,
    onClosePreview: () -> Unit,
    onPatch: ((NodeData) -> NodeData) -> Unit,
    onRemove: () -> Unit,
    onCollapse: (() -> Unit)?,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    val app = apps.firstOrNull { it.id == node.data.appId }
    val upstream = graph.upstreamOf(node.id)
    Column(modifier = modifier) {
        Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 14.dp, bottom = 12.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                NodeMark(node, 32.dp)
                Column(Modifier.weight(1f)) {
                    Text(
                        text = displayName(node),
                        color = colors.ink,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${kindLabel(node.kind)} · ${app?.name ?: node.data.appId.ifBlank { t(S.CommonNoService) }}",
                        color = colors.mute,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (onCollapse != null) {
                    IconButton(icon = AppIcon.ChevronRight, label = t(S.BuilderCollapsePanel), onClick = onCollapse, iconSize = 15.dp)
                }
                IconButton(icon = AppIcon.X, label = t(S.BuilderClosePanel), onClick = onClose, iconSize = 15.dp)
            }
            TabBar(
                tabs = listOf(
                    InspectorTab.Configure to t(S.BuilderTabConfigure),
                    InspectorTab.Data to t(S.BuilderTabData, upstream.size),
                    InspectorTab.Output to t(S.BuilderTabOutput),
                ),
                selected = tab,
                onSelect = onTab,
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
            )
        }
        TopRule()
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            when (tab) {
                InspectorTab.Configure -> ConfigureTab(
                    node = node,
                    app = app,
                    apps = apps,
                    connections = connections,
                    preview = preview,
                    onPreview = onPreview,
                    onClosePreview = onClosePreview,
                    onMappingTarget = onMappingTarget,
                    onPatch = onPatch,
                    onRemove = onRemove,
                )
                InspectorTab.Data -> DataTab(
                    upstream = upstream,
                    graph = graph,
                    displayName = displayName,
                    apps = apps,
                    mappingTarget = mappingTarget,
                    onCancelMapping = { onMappingTarget(null) },
                    onInsert = { token ->
                        val target = mappingTarget ?: node.data.inputs.keys.firstOrNull() ?: "status"
                        onPatch { it.copy(inputs = it.inputs + (target to token)) }
                        onTab(InspectorTab.Configure)
                    },
                )
                InspectorTab.Output -> OutputTab(node = node, outputs = outputsOf(app, node))
            }
        }
    }
}

@Composable
private fun ColumnScope.ConfigureTab(
    node: GraphNode,
    app: AppCatalogueEntry?,
    apps: List<AppCatalogueEntry>,
    connections: List<ConnectionResource>,
    preview: PreviewState?,
    onPreview: () -> Unit,
    onClosePreview: () -> Unit,
    onMappingTarget: (String?) -> Unit,
    onPatch: ((NodeData) -> NodeData) -> Unit,
    onRemove: () -> Unit,
) {
    val colors = LocalAppColors.current
    val data = node.data
    LabeledInput(t(S.BuilderName)) {
        BuilderInput(value = data.name, onValueChange = { value -> onPatch { it.copy(name = value.take(60)) } }, label = t(S.BuilderName))
    }

    if (node.kind == NodeKind.Trigger || node.kind == NodeKind.Action) {
        val isTrigger = node.kind == NodeKind.Trigger
        LabeledInput(t(S.BuilderService)) {
            SelectField(
                value = data.appId,
                options = apps.filter { (if (isTrigger) it.triggers else it.actions).isNotEmpty() }.map { it.id to it.name },
                placeholder = t(S.BuilderChooseService),
                label = t(S.BuilderService),
                onSelect = { id ->
                    onPatch { it.copy(appId = id, key = "", credentialId = "", inputs = emptyMap()) }
                    onMappingTarget(null)
                },
            )
        }
        LabeledInput(kindLabel(node.kind)) {
            SelectField(
                value = data.key,
                options = (if (isTrigger) app?.triggers else app?.actions).orEmpty().toList(),
                placeholder = t(S.BuilderChooseOne),
                label = kindLabel(node.kind),
                onSelect = { key ->
                    onPatch { it.copy(key = key, inputs = emptyMap()) }
                    onMappingTarget(null)
                },
            )
        }
        if (app != null && app.auth.type != "none") {
            LabeledInput(t(S.BuilderConnection)) {
                SelectField(
                    value = data.credentialId,
                    options = listOf("" to t(S.CommonNone)) + connections
                        .filter { it.appId == data.appId && it.status == ConnectionStatus.ACTIVE }
                        .map { it.id to (it.account ?: it.appName) },
                    placeholder = t(S.CommonNone),
                    label = t(S.BuilderConnection),
                    onSelect = { id -> onPatch { it.copy(credentialId = id) } },
                )
            }
        }
        if (isTrigger) {
            LabeledInput(t(S.BuilderPollInterval)) {
                BuilderInput(
                    value = data.inputs["intervalSec"] ?: "60",
                    onValueChange = { value -> onPatch { it.copy(inputs = it.inputs + ("intervalSec" to value)) } },
                    number = true,
                    label = t(S.BuilderPollInterval),
                )
            }
        }
        fieldsOf(app, node).forEach { field ->
            FieldEditor(
                field = field,
                value = data.inputs[field.key].orEmpty(),
                onValueChange = { value -> onPatch { it.copy(inputs = it.inputs + (field.key to value)) } },
                onFocus = { onMappingTarget(field.key) },
            )
        }
        if (node.kind == NodeKind.Action && app?.actionPreview?.get(data.key) == true) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(text = t(S.BuilderPreviewRequest), onClick = onPreview, modifier = Modifier.fillMaxWidth())
                Hint(t(S.BuilderPreviewHelp))
                if (preview != null && preview.nodeId == node.id) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .border(1.dp, colors.line, RoundedCornerShape(8.dp)),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().background(colors.fill).padding(horizontal = 8.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (preview.failed) t(S.BuilderPreviewFailed) else t(S.BuilderPreviewTitle),
                                color = colors.ink,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = t(S.CommonClose),
                                color = colors.ink,
                                fontSize = 11.sp,
                                modifier = Modifier.clickable(role = Role.Button, onClick = onClosePreview),
                            )
                        }
                        Text(
                            text = preview.text.ifBlank { "…" },
                            color = if (preview.failed) colors.bad else colors.ink,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.padding(8.dp),
                        )
                    }
                }
            }
        }
    }

    if (node.kind == NodeKind.Branch || node.kind == NodeKind.Filter) {
        Group(t(S.BuilderCondition)) {
            LabeledInput(t(S.BuilderLeftValue)) {
                BuilderInput(
                    value = data.left,
                    onValueChange = { value -> onPatch { it.copy(left = value) } },
                    placeholder = t(S.BuilderLeftPlaceholder),
                    mono = true,
                    label = t(S.BuilderLeftValue),
                )
            }
            LabeledInput(t(S.BuilderOperator)) {
                SelectField(
                    value = data.op,
                    options = CONDITION_OPS.map { it to it },
                    placeholder = data.op,
                    label = t(S.BuilderOperator),
                    onSelect = { op -> onPatch { it.copy(op = op) } },
                )
            }
            LabeledInput(t(S.BuilderRightValue)) {
                BuilderInput(
                    value = data.right,
                    onValueChange = { value -> onPatch { it.copy(right = value) } },
                    mono = true,
                    label = t(S.BuilderRightValue),
                )
            }
        }
    }

    if (node.kind == NodeKind.Loop) {
        LabeledInput(t(S.BuilderItemsExpression)) {
            BuilderInput(
                value = data.items,
                onValueChange = { value -> onPatch { it.copy(items = value) } },
                mono = true,
                label = t(S.BuilderItemsExpression),
            )
        }
    }
    if (node.kind == NodeKind.Delay) {
        LabeledInput(t(S.BuilderDelayMs)) {
            BuilderInput(
                value = data.forMs,
                onValueChange = { value -> onPatch { it.copy(forMs = value) } },
                number = true,
                label = t(S.BuilderDelayMs),
            )
        }
    }

    if (node.kind != NodeKind.Trigger) {
        Group(t(S.BuilderOnErrorTitle)) {
            LabeledInput(t(S.BuilderOnErrorStrategy)) {
                SelectField(
                    value = data.onError.wire,
                    options = listOf(
                        ErrorChoice.Stop.wire to t(S.BuilderOnErrorStop),
                        ErrorChoice.Continue.wire to t(S.BuilderOnErrorContinue),
                        ErrorChoice.Retry.wire to t(S.BuilderOnErrorRetry),
                    ),
                    placeholder = t(S.BuilderOnErrorStop),
                    label = t(S.BuilderOnErrorStrategy),
                    onSelect = { wire -> onPatch { it.copy(onError = ErrorChoice.of(wire)) } },
                )
            }
            if (data.onError == ErrorChoice.Retry) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledInput(t(S.BuilderOnErrorMaxAttempts), Modifier.weight(1f)) {
                        BuilderInput(data.maxRetries, { v -> onPatch { it.copy(maxRetries = v) } }, placeholder = "3", number = true, label = t(S.BuilderOnErrorMaxAttempts))
                    }
                    LabeledInput(t(S.BuilderOnErrorBaseDelay), Modifier.weight(1f)) {
                        BuilderInput(data.baseDelayMs, { v -> onPatch { it.copy(baseDelayMs = v) } }, placeholder = "1000", number = true, label = t(S.BuilderOnErrorBaseDelay))
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledInput(t(S.BuilderOnErrorMaxDelay), Modifier.weight(1f)) {
                        BuilderInput(data.maxDelayMs, { v -> onPatch { it.copy(maxDelayMs = v) } }, placeholder = "30000", number = true, label = t(S.BuilderOnErrorMaxDelay))
                    }
                    LabeledInput(t(S.BuilderOnErrorMultiplier), Modifier.weight(1f)) {
                        BuilderInput(data.multiplier, { v -> onPatch { it.copy(multiplier = v) } }, placeholder = "2", number = true, label = t(S.BuilderOnErrorMultiplier))
                    }
                }
                Text(t(S.BuilderOnErrorHint), color = colors.mute, fontSize = 11.5.sp, lineHeight = 16.sp)
            }
        }
        TopRule()
        Button(text = t(S.BuilderDeleteStep), onClick = onRemove, variant = ButtonVariant.Danger, small = true)
    }
}

@Composable
private fun DataTab(
    upstream: List<GraphNode>,
    graph: BuilderGraph,
    displayName: (GraphNode) -> String,
    apps: List<AppCatalogueEntry>,
    mappingTarget: String?,
    onCancelMapping: () -> Unit,
    onInsert: (String) -> Unit,
) {
    val colors = LocalAppColors.current
    Text(t(S.BuilderMappingHelp), color = colors.mute, fontSize = 11.5.sp, lineHeight = 17.sp)
    if (mappingTarget != null) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(colors.accentSoft)
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("${t(S.BuilderMappingInto)} ", color = colors.accent, fontSize = 11.5.sp)
            Text(mappingTarget, color = colors.accent, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Text(
                t(S.CommonCancel),
                color = colors.accent,
                fontSize = 11.5.sp,
                modifier = Modifier.clickable(role = Role.Button, onClick = onCancelMapping),
            )
        }
    }
    if (upstream.isEmpty()) DashedNote(t(S.BuilderNoUpstream))
    upstream.forEach { source ->
        val outputs = outputsOf(apps.firstOrNull { it.id == source.data.appId }, source)
        val step = graph.nodes.indexOf(source) + 1
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .border(1.dp, colors.line, RoundedCornerShape(8.dp)),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().background(colors.fill).padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier.size(17.dp).clip(RoundedCornerShape(5.dp)).background(colors.card),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("$step", color = colors.ink, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold)
                }
                NodeMark(source, 14.dp)
                Text(
                    displayName(source),
                    color = colors.ink,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }
            if (outputs.isEmpty()) {
                TopRule()
                Text(t(S.BuilderNoDeclaredOutputs), color = colors.faint, fontSize = 11.sp, modifier = Modifier.padding(8.dp))
            }
            outputs.forEach { output ->
                TopRule()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Button) { onInsert("{{ ${source.id}.${output.key} }}") }
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(output.label, color = colors.ink, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    TypeChip(output.type)
                    Text(
                        output.key,
                        color = colors.faint,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.widthIn(max = 90.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun OutputTab(node: GraphNode, outputs: List<CatalogueField>) {
    val colors = LocalAppColors.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(t(S.BuilderOutputs), color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        Text(t(S.BuilderOutputsHint), color = colors.mute, fontSize = 11.sp)
        if (outputs.isEmpty()) DashedNote(t(S.BuilderNoOutputs))
        outputs.forEach { output ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        output.label,
                        color = colors.ink,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    TypeChip(output.type)
                }
                Text(
                    "{{ ${node.id}.${output.key} }}",
                    color = colors.faint,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun FieldEditor(
    field: CatalogueField,
    value: String,
    onValueChange: (String) -> Unit,
    onFocus: () -> Unit,
) {
    val colors = LocalAppColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FieldLabel(field.label, Modifier.weight(1f))
            if (field.required) TypeChip(t(S.BuilderRequired), colors.warn)
            TypeChip(field.type)
        }
        when {
            field.type == "select" && field.choices.isNotEmpty() -> SelectField(
                value = value,
                options = listOf("" to t(S.CommonDefault)) + field.choices.toList(),
                placeholder = t(S.CommonDefault),
                label = field.label,
                onSelect = { onFocus(); onValueChange(it) },
            )
            field.type == "boolean" -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val defaultOn = (field.default as? JsonPrimitive)?.booleanOrNull == true
                Switch(
                    checked = if (value.isEmpty()) defaultOn else value == "true",
                    onCheckedChange = { onFocus(); onValueChange(if (it) "true" else "false") },
                    label = field.label,
                )
                Text(field.label, color = colors.ink, fontSize = 12.sp)
            }
            else -> BuilderInput(
                value = value,
                onValueChange = onValueChange,
                placeholder = when {
                    field.key == "status" -> "{{ trigger.account }}"
                    else -> (field.default as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull.orEmpty()
                },
                mono = true,
                minLines = when (field.type) {
                    "json" -> 4
                    "text" -> 3
                    else -> 1
                },
                password = field.secret,
                number = field.type == "number",
                label = field.label,
                onFocused = onFocus,
            )
        }
        field.helpText?.let { Hint(it) }
        if (value.contains("{{")) {
            Text(
                value,
                color = colors.accent,
                fontSize = 11.5.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.clip(RoundedCornerShape(5.dp)).background(colors.accentSoft).padding(horizontal = 6.dp, vertical = 1.dp),
            )
        }
    }
}

@Composable
internal fun BuilderInput(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    mono: Boolean = false,
    minLines: Int = 1,
    password: Boolean = false,
    number: Boolean = false,
    label: String? = null,
    onFocused: () -> Unit = {},
) {
    val colors = LocalAppColors.current
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    LaunchedEffect(focused) { if (focused) onFocused() }
    val shape = RoundedCornerShape(8.dp)
    val family = if (mono) FontFamily.Monospace else null
    val size = if (mono) 12.sp else 13.5.sp
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier
            .fillMaxWidth()
            .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
            .defaultMinSize(minHeight = 36.dp)
            .background(colors.card, shape)
            .border(1.dp, if (focused) colors.accent else colors.lineStrong, shape)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        textStyle = LocalTextStyle.current.merge(TextStyle(color = colors.ink, fontSize = size, fontFamily = family, lineHeight = 18.sp)),
        singleLine = minLines == 1,
        minLines = minLines,
        cursorBrush = SolidColor(colors.accent),
        visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            keyboardType = when {
                password -> KeyboardType.Password
                number -> KeyboardType.Number
                else -> KeyboardType.Text
            },
        ),
        interactionSource = interaction,
        decorationBox = { inner ->
            Box(Modifier.fillMaxWidth()) {
                if (value.isEmpty()) {
                    Text(placeholder, color = colors.faint, fontSize = size, fontFamily = family, maxLines = 1)
                }
                inner()
            }
        },
    )
}

@Composable
internal fun SelectField(
    value: String,
    options: List<Pair<String, String>>,
    placeholder: String,
    label: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    var open by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(8.dp)
    val current = options.firstOrNull { it.first == value }?.second
    Box(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 36.dp)
                .clip(shape)
                .background(colors.card)
                .border(1.dp, if (open) colors.accent else colors.lineStrong, shape)
                .clickable(role = Role.DropdownList) { open = true }
                .semantics { contentDescription = label }
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = current ?: placeholder,
                color = if (current == null) colors.faint else colors.ink,
                fontSize = 13.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Icon(AppIcon.ChevronDown, size = 14.dp, tint = colors.mute)
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            containerColor = colors.card,
        ) {
            options.forEach { (key, text) ->
                DropdownMenuItem(
                    text = {
                        Text(
                            text,
                            color = colors.ink,
                            fontSize = 13.5.sp,
                            fontWeight = if (key == value) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    },
                    onClick = {
                        open = false
                        onSelect(key)
                    },
                )
            }
        }
    }
}

@Composable
internal fun <T> TabBar(
    tabs: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(9.dp))
            .background(colors.fill)
            .padding(2.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        tabs.forEach { (value, text) ->
            val active = value == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (active) colors.card else Color.Transparent)
                    .selectable(selected = active, role = Role.Tab) { onSelect(value) }
                    .padding(vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text,
                    color = if (active) colors.ink else colors.mute,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun LabeledInput(text: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FieldLabel(text)
        content()
    }
}

@Composable
private fun Group(title: String, content: @Composable ColumnScope.() -> Unit) {
    val colors = LocalAppColors.current
    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.fill).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        content()
    }
}

@Composable
private fun TypeChip(text: String, color: Color = LocalAppColors.current.mute) {
    val colors = LocalAppColors.current
    Text(
        text,
        color = color,
        fontSize = 9.5.sp,
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(colors.fill).padding(horizontal = 6.dp, vertical = 1.dp),
    )
}

@Composable
private fun Hint(text: String) {
    Text(text, color = LocalAppColors.current.mute, fontSize = 11.sp, lineHeight = 15.sp)
}

@Composable
private fun DashedNote(text: String) {
    val colors = LocalAppColors.current
    Text(
        text,
        color = colors.mute,
        fontSize = 11.5.sp,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .border(1.dp, colors.lineStrong, RoundedCornerShape(8.dp))
            .padding(12.dp),
    )
}

@Composable
internal fun InspectorEmpty(modifier: Modifier = Modifier) {
    val colors = LocalAppColors.current
    Column(
        modifier = modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(colors.fill),
            contentAlignment = Alignment.Center,
        ) {
            Icon(AppIcon.List, size = 20.dp, tint = colors.mute)
        }
        Text(
            t(S.BuilderSelectStep),
            color = colors.mute,
            fontSize = 12.5.sp,
            modifier = Modifier.padding(top = 12.dp),
        )
    }
}
