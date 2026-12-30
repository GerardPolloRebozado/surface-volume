package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.random.Random
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.ConnectionResource
import org.surfacevolume.surface.LocalApiConfig
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.MobileApi
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.IconButton
import org.surfacevolume.surface.components.ServiceIcon
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.messageIn
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.i18n.tPlural
import org.surfacevolume.surface.i18n.translate

private val prettyJson = Json { prettyPrint = true }

private fun newNodeId(kind: NodeKind): String =
    "${kind.wire}-${(1..7).map { "abcdefghijklmnopqrstuvwxyz0123456789"[Random.nextInt(36)] }.joinToString("")}"

private fun runLabel(language: Language, status: String?): String = when (status) {
    null -> translate(language, S.BuilderRunUnknown)
    "succeeded" -> translate(language, S.StatusSucceeded)
    "failed" -> translate(language, S.StatusFailed)
    else -> status
}

@Composable
internal fun BuilderScreen(
    workflowId: String?,
    apps: List<AppCatalogueEntry>,
    connections: List<ConnectionResource>,
    onBack: () -> Unit,
) {
    val colors = LocalAppColors.current
    val language = LocalLanguage.current
    val api = LocalApiConfig.current
    val density = LocalDensity.current.density
    val scope = rememberCoroutineScope()

    var loading by remember { mutableStateOf(workflowId != null) }
    var graph by remember { mutableStateOf(BuilderGraph.empty()) }
    var name by remember { mutableStateOf(translate(language, S.WorkflowsUntitled)) }
    var selected by remember { mutableStateOf(TRIGGER_ID) }
    var panelOpen by remember { mutableStateOf(true) }
    var sheetOpen by remember { mutableStateOf(false) }
    var tab by remember { mutableStateOf(InspectorTab.Configure) }
    var mappingTarget by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<PreviewState?>(null) }
    var dirty by remember { mutableStateOf(false) }
    var running by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var messageAlert by remember { mutableStateOf(false) }
    val runStatus = remember { mutableStateMapOf<String, RunTone>() }
    var paletteOpen by remember { mutableStateOf(false) }
    var issuesOpen by remember { mutableStateOf(false) }
    var linking by remember { mutableStateOf<PortRef?>(null) }
    var viewport by remember { mutableStateOf(Viewport()) }
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var fitted by remember { mutableStateOf(false) }

    LaunchedEffect(workflowId) {
        if (workflowId == null) return@LaunchedEffect
        try {
            val detail = MobileApi.workflow(api, workflowId)
            graph = BuilderGraph.fromWorkflow(detail.trigger, detail.nodes, detail.links)
            name = detail.name
        } catch (error: Exception) {
            message = error.messageIn(language, S.CommonLoadFailed)
            messageAlert = true
        } finally {
            loading = false
        }
    }

    LaunchedEffect(loading, canvasSize) {
        if (!loading && !fitted && canvasSize != IntSize.Zero) {
            viewport = fitViewport(graph, canvasSize, density)
            fitted = true
        }
    }

    val issues = graph.issues(apps)
    val issueIds = issues.map { it.nodeId }.toSet()
    val displayName: (GraphNode) -> String = { node ->
        node.data.name.ifBlank {
            if (node.kind == NodeKind.Trigger) {
                translate(language, S.BuilderKindTrigger)
            } else {
                translate(language, S.BuilderStep, graph.nodes.indexOf(node) + 1)
            }
        }
    }
    val selectedNode = graph.node(selected)

    fun edit(transform: (BuilderGraph) -> BuilderGraph) {
        graph = transform(graph)
        dirty = true
    }

    fun select(id: String) {
        selected = id
        tab = InspectorTab.Configure
        panelOpen = true
        sheetOpen = true
    }

    fun remove(id: String) {
        edit { it.remove(id) }
        if (selected == id) selected = ""
    }

    fun addNode(kind: NodeKind) {
        val id = newNodeId(kind)
        edit { it.add(kind, id) }
        paletteOpen = false
        select(id)
    }

    suspend fun persist(): Boolean {
        if (workflowId == null) {
            message = translate(language, S.BuilderUnknownWorkflow)
            messageAlert = true
            return false
        }
        message = null
        messageAlert = false
        return try {
            MobileApi.saveWorkflow(
                api,
                workflowId,
                name.trim().ifEmpty { translate(language, S.WorkflowsUntitled) },
                graph.definition(),
            )
            dirty = false
            true
        } catch (error: Exception) {
            message = error.messageIn(language, S.BuilderSaveFailed)
            messageAlert = true
            false
        }
    }

    fun testRun() {
        if (workflowId == null || running) return
        scope.launch {
            if (!persist()) return@launch
            running = true
            runStatus.clear()
            runStatus[TRIGGER_ID] = RunTone.Running
            message = translate(language, S.BuilderStartingRun)
            try {
                val runId = MobileApi.runWorkflow(api, workflowId).runId
                var detail = MobileApi.runDetail(api, runId)
                repeat(30) {
                    if (detail.status in setOf("succeeded", "failed", "cancelled")) return@repeat
                    delay(700)
                    detail = MobileApi.runDetail(api, runId)
                }
                runStatus.clear()
                detail.steps.forEach { runStatus[it.nodeId] = stepTone(it.status) }
                message = translate(language, S.BuilderRunResult, runLabel(language, detail.status))
                messageAlert = detail.status == "failed"
            } catch (error: Exception) {
                message = error.messageIn(language, S.CommonLoadFailed)
                messageAlert = true
            } finally {
                running = false
            }
        }
    }

    fun showPreview() {
        val node = selectedNode ?: return
        preview = PreviewState(node.id, "", false)
        scope.launch {
            preview = try {
                val result = MobileApi.previewAction(api, node.data.appId, node.data.key, node.data.inputs)
                PreviewState(node.id, prettyJson.encodeToString(JsonElement.serializer(), result.request), false)
            } catch (error: Exception) {
                PreviewState(node.id, error.messageIn(language, S.CommonLoadFailed), true)
            }
        }
    }

    fun zoomBy(factor: Float) {
        viewport = viewport.zoomAround(factor, Offset(canvasSize.width / 2f, canvasSize.height / 2f))
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.win)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
            val wide = maxWidth >= 768.dp
            val showSteps = maxWidth >= 1024.dp
            val sheetHeight = maxHeight * 0.62f
            val sheetVisible = !wide && sheetOpen && selectedNode != null
            val showStatus = maxWidth >= 600.dp

            Column(Modifier.fillMaxSize()) {
                BuilderTopBar(
                    name = name,
                    onName = { name = it; dirty = true },
                    dirty = dirty,
                    issueCount = issues.size,
                    running = running,
                    wide = wide,
                    showStatus = showStatus,
                    onBack = onBack,
                    onIssues = { issuesOpen = !issuesOpen },
                    onRun = ::testRun,
                    onSave = { scope.launch { persist() } },
                )
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    if (showSteps) {
                        StepsSidebar(
                            graph = graph,
                            selected = selected,
                            issueIds = issueIds,
                            displayName = displayName,
                            onSelect = ::select,
                            onAdd = { paletteOpen = true },
                        )
                    }
                    BuilderCanvas(
                        graph = graph,
                        displayName = displayName,
                        selected = selected,
                        issueIds = issueIds,
                        runStatus = runStatus,
                        viewport = viewport,
                        onViewport = { viewport = it },
                        linking = linking,
                        onLinking = { linking = it },
                        onSelect = ::select,
                        onMove = { id, dx, dy -> graph = graph.move(id, dx, dy) },
                        onConnect = { from, target -> edit { it.connect(from.nodeId, from.handle, target) } },
                        onRemove = ::remove,
                        onRemoveEdge = { id -> edit { it.removeEdge(id) } },
                        onBackgroundTap = {
                            paletteOpen = false
                            issuesOpen = false
                            linking = null
                        },
                        onSize = { canvasSize = it },
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    ) {
                        CanvasToolbar(
                            zoom = viewport.zoom,
                            onAdd = { paletteOpen = !paletteOpen },
                            onZoomOut = { zoomBy(1f / 1.2f) },
                            onReset = { viewport = Viewport() },
                            onZoomIn = { zoomBy(1.2f) },
                            onFit = { viewport = fitViewport(graph, canvasSize, density) },
                            modifier = Modifier.align(Alignment.TopStart).padding(12.dp),
                        )
                        if (paletteOpen) {
                            Palette(onAdd = ::addNode, modifier = Modifier.align(Alignment.TopStart).padding(start = 12.dp, top = 60.dp))
                        }
                        if (!sheetVisible) {
                            MiniMap(graph, viewport, canvasSize, Modifier.align(Alignment.BottomEnd).padding(12.dp))
                        }
                        val bottomInset = if (sheetVisible) sheetHeight + 12.dp else 12.dp
                        if (linking != null) {
                            LinkHint(
                                onCancel = { linking = null },
                                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset + if (message != null) 64.dp else 0.dp),
                            )
                        }
                        message?.let {
                            RunToast(
                                text = it,
                                alert = messageAlert,
                                graph = graph,
                                runStatus = runStatus,
                                onDismiss = { message = null },
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(start = 12.dp, end = if (sheetVisible) 12.dp else 174.dp, bottom = bottomInset),
                            )
                        }
                        if (loading) {
                            Text(
                                t(S.BuilderLoading),
                                color = colors.mute,
                                fontSize = 12.sp,
                                modifier = Modifier.align(Alignment.Center),
                            )
                        }
                    }
                    if (wide) {
                        InspectorPanel(open = panelOpen, onOpen = { panelOpen = it }) {
                            if (selectedNode == null) {
                                InspectorEmpty()
                            } else {
                                InspectorContent(
                                    graph = graph,
                                    node = selectedNode,
                                    displayName = displayName,
                                    apps = apps,
                                    connections = connections,
                                    tab = tab,
                                    onTab = { tab = it },
                                    mappingTarget = mappingTarget,
                                    onMappingTarget = { mappingTarget = it },
                                    preview = preview,
                                    onPreview = ::showPreview,
                                    onClosePreview = { preview = null },
                                    onPatch = { transform -> edit { it.patch(selectedNode.id, transform) } },
                                    onRemove = { remove(selectedNode.id) },
                                    onCollapse = { panelOpen = false },
                                    onClose = { selected = "" },
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                        }
                    }
                }
            }

            if (sheetVisible && selectedNode != null) {
                BottomSheet(height = sheetHeight, modifier = Modifier.align(Alignment.BottomCenter)) {
                    InspectorContent(
                        graph = graph,
                        node = selectedNode,
                        displayName = displayName,
                        apps = apps,
                        connections = connections,
                        tab = tab,
                        onTab = { tab = it },
                        mappingTarget = mappingTarget,
                        onMappingTarget = { mappingTarget = it },
                        preview = preview,
                        onPreview = ::showPreview,
                        onClosePreview = { preview = null },
                        onPatch = { transform -> edit { it.patch(selectedNode.id, transform) } },
                        onRemove = { remove(selectedNode.id) },
                        onCollapse = null,
                        onClose = { sheetOpen = false },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }

            if (issuesOpen) {
                IssuesPopover(
                    issues = issues,
                    onPick = { issue ->
                        select(issue.nodeId)
                        issuesOpen = false
                    },
                    onClose = { issuesOpen = false },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(top = 56.dp, end = 12.dp, start = 12.dp)
                        .widthIn(max = 380.dp),
                )
            }
        }
    }
}

@Composable
private fun BuilderTopBar(
    name: String,
    onName: (String) -> Unit,
    dirty: Boolean,
    issueCount: Int,
    running: Boolean,
    wide: Boolean,
    showStatus: Boolean,
    onBack: () -> Unit,
    onIssues: () -> Unit,
    onRun: () -> Unit,
    onSave: () -> Unit,
) {
    val colors = LocalAppColors.current
    val nameLabel = t(S.BuilderWorkflowName)
    Column(Modifier.fillMaxWidth().background(colors.card)) {
        Row(
            modifier = Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            IconButton(icon = AppIcon.ArrowLeft, label = t(S.BuilderBackToWorkflows), onClick = onBack, iconSize = 17.dp)
            BasicTextField(
                value = name,
                onValueChange = onName,
                singleLine = true,
                textStyle = LocalTextStyle.current.merge(TextStyle(color = colors.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)),
                cursorBrush = SolidColor(colors.accent),
                modifier = Modifier
                    .weight(1f, fill = !wide)
                    .then(if (wide) Modifier.widthIn(min = 120.dp, max = 260.dp) else Modifier)
                    .semantics { contentDescription = nameLabel }
                    .padding(horizontal = 6.dp, vertical = 4.dp),
            )
            if (wide) androidx.compose.foundation.layout.Spacer(Modifier.weight(1f))
            if (showStatus) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(6.dp).clip(CircleShape).background(if (dirty) colors.warn else colors.ok))
                    Text(if (dirty) t(S.BuilderUnsaved) else t(S.BuilderSaved), color = colors.mute, fontSize = 11.sp)
                }
            }
            val issueText = if (issueCount > 0) {
                tPlural(S.BuilderIssueCountOne, S.BuilderIssueCountOther, issueCount)
            } else {
                t(S.BuilderValid)
            }
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (issueCount > 0) colors.warnSoft else colors.okSoft)
                    .clickable(role = Role.Button, onClick = onIssues)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                val tint = if (issueCount > 0) colors.warn else colors.ok
                Icon(if (issueCount > 0) AppIcon.Alert else AppIcon.Check, size = 13.dp, tint = tint, strokeWidth = 1.9.dp)
                Text(issueText, color = tint, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
            BarButton(
                icon = if (running) AppIcon.Pause else AppIcon.Play,
                text = if (wide) (if (running) t(S.BuilderRunning) else t(S.BuilderTestRun)) else null,
                label = t(S.BuilderTestRun),
                accent = false,
                enabled = !running,
                onClick = onRun,
            )
            BarButton(icon = AppIcon.Check, text = t(S.BuilderSave), label = t(S.BuilderSave), accent = true, onClick = onSave)
        }
        TopRule()
    }
}

@Composable
private fun BarButton(
    icon: AppIcon,
    text: String?,
    label: String,
    accent: Boolean,
    onClick: () -> Unit,
    enabled: Boolean = true,
) {
    val colors = LocalAppColors.current
    val foreground = if (accent) colors.onAccent else colors.ink
    Row(
        modifier = Modifier
            .height(30.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(if (accent) colors.accent else colors.fill)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label }
            .padding(horizontal = if (text == null) 8.dp else 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, size = 14.dp, tint = foreground, strokeWidth = 1.9.dp)
        if (text != null) Text(text, color = foreground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
private fun StepsSidebar(
    graph: BuilderGraph,
    selected: String,
    issueIds: Set<String>,
    displayName: (GraphNode) -> String,
    onSelect: (String) -> Unit,
    onAdd: () -> Unit,
) {
    val colors = LocalAppColors.current
    Row(Modifier.width(241.dp).fillMaxHeight()) {
        Column(Modifier.width(240.dp).fillMaxHeight().background(colors.card)) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 8.dp, top = 10.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(t(S.BuilderSteps), color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text("${graph.nodes.size}", color = colors.faint, fontSize = 11.sp)
                IconButton(icon = AppIcon.Plus, label = t(S.BuilderAddStep), onClick = onAdd, iconSize = 15.dp)
            }
            Column(
                modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                graph.nodes.forEachIndexed { index, node ->
                    val active = node.id == selected
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (active) colors.fill else Color.Transparent)
                            .clickable(role = Role.Button) { onSelect(node.id) }
                            .padding(horizontal = 6.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier.size(18.dp).clip(RoundedCornerShape(5.dp)).background(if (active) colors.accent else colors.fill),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("${index + 1}", color = if (active) colors.onAccent else colors.mute, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        }
                        val service = Service.from(node.data.appId)
                        ServiceIcon(icon = service.icon, tint = service.tint, size = 14.dp)
                        Text(
                            displayName(node),
                            color = if (node.id in issueIds) colors.warn else colors.ink,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .padding(start = 6.dp, end = 6.dp, top = 4.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, colors.lineStrong, RoundedCornerShape(8.dp))
                        .clickable(role = Role.Button, onClick = onAdd)
                        .padding(horizontal = 8.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("+", color = colors.faint, fontSize = 12.sp, modifier = Modifier.width(18.dp))
                    Text(t(S.BuilderAddStep), color = colors.faint, fontSize = 12.sp)
                }
            }
            TopRule()
            Text(t(S.BuilderStepsHint), color = colors.faint, fontSize = 10.5.sp, lineHeight = 15.sp, modifier = Modifier.padding(10.dp))
        }
        Box(Modifier.width(1.dp).fillMaxHeight().background(colors.line))
    }
}

@Composable
private fun InspectorPanel(open: Boolean, onOpen: (Boolean) -> Unit, content: @Composable () -> Unit) {
    val colors = LocalAppColors.current
    Row(Modifier.width(if (open) 341.dp else 45.dp).fillMaxHeight()) {
        Box(Modifier.width(1.dp).fillMaxHeight().background(colors.line))
        Box(Modifier.weight(1f).fillMaxHeight().background(colors.card)) {
            if (open) {
                content()
            } else {
                IconButton(
                    icon = AppIcon.ChevronLeft,
                    label = t(S.BuilderExpandPanel),
                    onClick = { onOpen(true) },
                    modifier = Modifier.align(Alignment.TopCenter).padding(top = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun BottomSheet(height: Dp, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val colors = LocalAppColors.current
    val shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .shadow(16.dp, shape, clip = false)
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.line, shape),
    ) {
        Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.width(36.dp).height(4.dp).clip(CircleShape).background(colors.lineStrong))
        }
        Box(Modifier.weight(1f).fillMaxWidth()) { content() }
    }
}

@Composable
private fun Palette(onAdd: (NodeKind) -> Unit, modifier: Modifier = Modifier) {
    val colors = LocalAppColors.current
    Column(
        modifier = modifier
            .width(220.dp)
            .shadow(8.dp, RoundedCornerShape(12.dp), clip = false)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.card)
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            t(S.BuilderAddAStep),
            color = colors.mute,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 4.dp, bottom = 2.dp),
        )
        listOf(
            Triple(NodeKind.Action, t(S.BuilderKindAction), AppIcon.Bolt),
            Triple(NodeKind.Branch, t(S.BuilderPaletteBranch), AppIcon.Split),
            Triple(NodeKind.Filter, t(S.BuilderKindFilter), AppIcon.Filter),
            Triple(NodeKind.Loop, t(S.BuilderKindLoop), AppIcon.Refresh),
            Triple(NodeKind.Delay, t(S.BuilderKindDelay), AppIcon.Clock),
        ).forEach { (kind, label, icon) ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.fill)
                    .border(1.dp, colors.line, RoundedCornerShape(8.dp))
                    .clickable(role = Role.Button) { onAdd(kind) }
                    .padding(horizontal = 10.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(icon, size = 15.dp, tint = colors.ink)
                Text(label, color = colors.ink, fontSize = 12.5.sp)
            }
        }
    }
}

@Composable
private fun RunToast(
    text: String,
    alert: Boolean,
    graph: BuilderGraph,
    runStatus: Map<String, RunTone>,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Row(
        modifier = modifier
            .widthIn(max = 660.dp)
            .fillMaxWidth()
            .shadow(8.dp, RoundedCornerShape(12.dp), clip = false)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.card)
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).background(if (alert) colors.badSoft else colors.accentSoft),
            contentAlignment = Alignment.Center,
        ) {
            Icon(if (alert) AppIcon.Alert else AppIcon.Play, size = 14.dp, tint = if (alert) colors.bad else colors.accent)
        }
        Column(Modifier.weight(1f)) {
            Text(t(S.BuilderTestRun), color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(text, color = colors.mute, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            graph.nodes.take(8).forEach { node ->
                Box(
                    Modifier.size(8.dp).clip(CircleShape).background(
                        when (runStatus[node.id]) {
                            RunTone.Ok -> colors.ok
                            RunTone.Bad -> colors.bad
                            RunTone.Running -> colors.accent
                            null -> colors.fill
                        },
                    ),
                )
            }
        }
        IconButton(icon = AppIcon.X, label = t(S.CommonClose), onClick = onDismiss, size = 24.dp, iconSize = 13.dp)
    }
}

@Composable
private fun LinkHint(onCancel: () -> Unit, modifier: Modifier = Modifier) {
    val colors = LocalAppColors.current
    Row(
        modifier = modifier
            .shadow(6.dp, CircleShape, clip = false)
            .clip(CircleShape)
            .background(colors.accent)
            .padding(start = 14.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(t(S.BuilderLinking), color = colors.onAccent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        Box(
            modifier = Modifier
                .clip(CircleShape)
                .background(colors.onAccent.copy(alpha = 0.18f))
                .clickable(role = Role.Button, onClick = onCancel)
                .padding(horizontal = 10.dp, vertical = 4.dp),
        ) {
            Text(t(S.CommonCancel), color = colors.onAccent, fontSize = 12.sp)
        }
    }
}

@Composable
private fun IssuesPopover(
    issues: List<BuilderIssue>,
    onPick: (BuilderIssue) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .shadow(12.dp, RoundedCornerShape(12.dp), clip = false)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.card)
            .border(1.dp, colors.line, RoundedCornerShape(12.dp))
            .padding(8.dp),
    ) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (issues.isEmpty()) t(S.BuilderWorkflowValid) else tPlural(S.BuilderIssueCountOne, S.BuilderIssueCountOther, issues.size),
                color = colors.ink,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            IconButton(icon = AppIcon.X, label = t(S.CommonClose), onClick = onClose, iconSize = 14.dp)
        }
        Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
            if (issues.isEmpty()) {
                Text(t(S.BuilderAllConnected), color = colors.mute, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 8.dp, vertical = 16.dp))
            }
            issues.forEach { issue ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable(role = Role.Button) { onPick(issue) }
                        .padding(8.dp),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(AppIcon.Alert, size = 14.dp, tint = colors.warn, modifier = Modifier.padding(top = 1.dp))
                    Text(t(issue.message), color = colors.ink, fontSize = 12.sp, lineHeight = 16.sp, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}
