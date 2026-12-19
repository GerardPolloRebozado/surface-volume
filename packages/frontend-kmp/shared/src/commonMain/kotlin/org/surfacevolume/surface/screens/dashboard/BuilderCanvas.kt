package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.PointMode
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt
import org.surfacevolume.surface.AppColors
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.IconButton
import org.surfacevolume.surface.components.ServiceIcon
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t

const val NODE_WIDTH = 248f
private const val PORT_PAD = 14f
private const val PORT_MAIN_Y = 24f
private const val PORT_YES_Y = 56f
private const val PORT_NO_Y = 80f
private const val NODE_HEIGHT = 70f
private const val BRANCH_HEIGHT = 100f
private const val MIN_ZOOM = 0.25f
private const val MAX_ZOOM = 2f

data class Viewport(val panX: Float = 0f, val panY: Float = 0f, val zoom: Float = 1f) {
    fun zoomAround(factor: Float, center: Offset): Viewport {
        val next = (zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)
        val ratio = next / zoom
        return Viewport(center.x - (center.x - panX) * ratio, center.y - (center.y - panY) * ratio, next)
    }
}

data class PortRef(val nodeId: String, val handle: String)

private data class DragLink(val from: PortRef, val end: Offset)

fun nodeHeight(kind: NodeKind): Float = if (kind == NodeKind.Branch) BRANCH_HEIGHT else NODE_HEIGHT

private fun outPort(node: GraphNode, handle: String): Offset = Offset(
    node.x + NODE_WIDTH,
    node.y + when (handle) {
        PORT_YES -> PORT_YES_Y
        PORT_NO -> PORT_NO_Y
        else -> PORT_MAIN_Y
    },
)

private fun inPort(node: GraphNode): Offset = Offset(node.x, node.y + PORT_MAIN_Y)

fun fitViewport(graph: BuilderGraph, size: IntSize, density: Float): Viewport {
    if (graph.nodes.isEmpty() || size.width == 0 || size.height == 0) return Viewport()
    val left = graph.nodes.minOf { it.x } - 40f
    val top = graph.nodes.minOf { it.y } - 40f
    val right = graph.nodes.maxOf { it.x + NODE_WIDTH } + 40f
    val bottom = graph.nodes.maxOf { it.y + nodeHeight(it.kind) } + 40f
    val zoom = min(size.width / ((right - left) * density), size.height / ((bottom - top) * density))
        .coerceIn(MIN_ZOOM, 1.25f)
    val scale = zoom * density
    return Viewport(
        panX = size.width / 2f - (left + right) / 2f * scale,
        panY = size.height / 2f - (top + bottom) / 2f * scale,
        zoom = zoom,
    )
}

private fun route(source: Offset, target: Offset): List<Offset> {
    val gap = 20f
    if (target.x >= source.x + gap * 2) {
        val mid = (source.x + target.x) / 2f
        return listOf(source, Offset(mid, source.y), Offset(mid, target.y), target)
    }
    val lane = if (abs(source.y - target.y) < 110f) max(source.y, target.y) + 80f else (source.y + target.y) / 2f
    return listOf(
        source,
        Offset(source.x + gap, source.y),
        Offset(source.x + gap, lane),
        Offset(target.x - gap, lane),
        Offset(target.x - gap, target.y),
        target,
    )
}

private fun middle(points: List<Offset>): Offset {
    val a = points[points.size / 2 - 1]
    val b = points[points.size / 2]
    return Offset((a.x + b.x) / 2f, (a.y + b.y) / 2f)
}

private fun roundedPath(points: List<Offset>, radius: Float): Path {
    val path = Path()
    path.moveTo(points.first().x, points.first().y)
    for (index in 1 until points.lastIndex) {
        val previous = points[index - 1]
        val corner = points[index]
        val next = points[index + 1]
        val inLength = (corner - previous).getDistance()
        val outLength = (next - corner).getDistance()
        if (inLength < 0.01f || outLength < 0.01f) continue
        val r = min(radius, min(inLength, outLength) / 2f)
        val start = corner - (corner - previous) * (r / inLength)
        val end = corner + (next - corner) * (r / outLength)
        path.lineTo(start.x, start.y)
        path.quadraticTo(corner.x, corner.y, end.x, end.y)
    }
    path.lineTo(points.last().x, points.last().y)
    return path
}

private fun Offset.distanceTo(other: Offset): Float {
    val dx = x - other.x
    val dy = y - other.y
    return sqrt(dx * dx + dy * dy)
}

@Composable
internal fun BuilderCanvas(
    graph: BuilderGraph,
    displayName: (GraphNode) -> String,
    selected: String,
    issueIds: Set<String>,
    runStatus: Map<String, RunTone>,
    viewport: Viewport,
    onViewport: (Viewport) -> Unit,
    linking: PortRef?,
    onLinking: (PortRef?) -> Unit,
    onSelect: (String) -> Unit,
    onMove: (String, Float, Float) -> Unit,
    onConnect: (PortRef, String) -> Unit,
    onRemove: (String) -> Unit,
    onRemoveEdge: (String) -> Unit,
    onBackgroundTap: () -> Unit,
    onSize: (IntSize) -> Unit,
    modifier: Modifier = Modifier,
    overlay: @Composable BoxScope.() -> Unit = {},
) {
    val colors = LocalAppColors.current
    val density = LocalDensity.current.density
    var dragLink by remember { mutableStateOf<DragLink?>(null) }
    val currentViewport by rememberUpdatedState(viewport)
    val currentOnViewport by rememberUpdatedState(onViewport)
    val currentGraph by rememberUpdatedState(graph)
    val currentOnConnect by rememberUpdatedState(onConnect)
    val currentOnMove by rememberUpdatedState(onMove)
    val currentOnSelect by rememberUpdatedState(onSelect)
    val currentOnBackgroundTap by rememberUpdatedState(onBackgroundTap)
    val removeLinkLabel = t(S.BuilderRemoveLink)
    val scale = viewport.zoom * density

    fun screen(world: Offset): Offset = Offset(viewport.panX + world.x * scale, viewport.panY + world.y * scale)

    fun dropTarget(end: Offset, from: String): String? = currentGraph.nodes.firstOrNull { node ->
        node.id != from && hasInputPort(node.kind) && (
            inPort(node).distanceTo(end) < 36f ||
                Rect(node.x, node.y, node.x + NODE_WIDTH, node.y + nodeHeight(node.kind)).contains(end)
            )
    }?.id

    Box(
        modifier = modifier
            .clipToBounds()
            .background(colors.canvas)
            .onSizeChanged(onSize)
            .pointerInput(Unit) {
                detectTransformGestures { centroid, pan, zoomChange, _ ->
                    val zoomed = currentViewport.zoomAround(zoomChange, centroid)
                    currentOnViewport(zoomed.copy(panX = zoomed.panX + pan.x, panY = zoomed.panY + pan.y))
                }
            }
            .pointerInput(Unit) {
                detectTapGestures(onTap = { currentOnBackgroundTap() })
            },
    ) {
        Canvas(Modifier.fillMaxSize()) {
            var spacing = 22f * scale
            while (spacing < 10f * density) spacing *= 2f
            val radius = max(1.15f * scale, 0.9f * density)
            val startX = viewport.panX - floor(viewport.panX / spacing) * spacing
            val startY = viewport.panY - floor(viewport.panY / spacing) * spacing
            val dots = ArrayList<Offset>()
            var x = startX
            while (x < size.width) {
                var y = startY
                while (y < size.height) {
                    dots += Offset(x, y)
                    y += spacing
                }
                x += spacing
            }
            drawPoints(dots, PointMode.Points, colors.canvasDot, strokeWidth = radius * 2f, cap = StrokeCap.Round)

            translate(viewport.panX, viewport.panY) {
                graph.edges.forEach { edge ->
                    val source = graph.node(edge.source) ?: return@forEach
                    val target = graph.node(edge.target) ?: return@forEach
                    val points = route(outPort(source, edge.sourceHandle), inPort(target)).map { it * scale }
                    val active = edge.source == selected || edge.target == selected
                    drawPath(
                        roundedPath(points, 8f * scale),
                        color = if (active) colors.accent else colors.lineStrong,
                        style = Stroke(width = 1.8f * scale, cap = StrokeCap.Round),
                    )
                }
                dragLink?.let { link ->
                    val source = graph.node(link.from.nodeId) ?: return@let
                    val points = route(outPort(source, link.from.handle), link.end).map { it * scale }
                    drawPath(
                        roundedPath(points, 8f * scale),
                        color = colors.accent,
                        style = Stroke(
                            width = 1.8f * scale,
                            cap = StrokeCap.Round,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f * scale, 5f * scale)),
                        ),
                    )
                }
            }
        }

        graph.nodes.forEachIndexed { index, node ->
            key(node.id) {
                NodeCard(
                    node = node,
                    title = displayName(node),
                    stepNumber = index + 1,
                    selected = node.id == selected,
                    hasIssue = node.id in issueIds,
                    run = runStatus[node.id],
                    linking = linking,
                    liveTarget = dragLink?.let { dropTarget(it.end, it.from.nodeId) } == node.id,
                    onTap = {
                        val armed = linking
                        if (armed != null && armed.nodeId != node.id && hasInputPort(node.kind)) {
                            onConnect(armed, node.id)
                            onLinking(null)
                        } else {
                            onLinking(null)
                            onSelect(node.id)
                        }
                    },
                    onDragStart = { currentOnSelect(node.id) },
                    onDrag = { dx, dy -> currentOnMove(node.id, dx, dy) },
                    onRemove = { onRemove(node.id) },
                    onPortTap = { handle ->
                        val ref = PortRef(node.id, handle)
                        onLinking(if (linking == ref) null else ref)
                    },
                    onPortDragStart = { handle -> dragLink = DragLink(PortRef(node.id, handle), outPort(node, handle)) },
                    onPortDrag = { dx, dy -> dragLink = dragLink?.let { it.copy(end = it.end + Offset(dx, dy)) } },
                    onPortDragEnd = {
                        dragLink?.let { link -> dropTarget(link.end, link.from.nodeId)?.let { currentOnConnect(link.from, it) } }
                        dragLink = null
                    },
                    modifier = Modifier
                        .offset {
                            IntOffset(
                                (viewport.panX + (node.x - PORT_PAD) * scale).roundToInt(),
                                (viewport.panY + node.y * scale).roundToInt(),
                            )
                        }
                        .graphicsLayer {
                            scaleX = viewport.zoom
                            scaleY = viewport.zoom
                            transformOrigin = TransformOrigin(0f, 0f)
                        },
                )
            }
        }

        if (selected.isNotEmpty()) {
            graph.edges.filter { it.source == selected || it.target == selected }.forEach { edge ->
                val source = graph.node(edge.source) ?: return@forEach
                val target = graph.node(edge.target) ?: return@forEach
                val mid = screen(middle(route(outPort(source, edge.sourceHandle), inPort(target))))
                key("remove-${edge.id}") {
                    Box(
                        modifier = Modifier
                            .offset { IntOffset((mid.x - 12.dp.toPx()).roundToInt(), (mid.y - 12.dp.toPx()).roundToInt()) }
                            .size(24.dp)
                            .shadow(2.dp, CircleShape)
                            .clip(CircleShape)
                            .background(colors.card)
                            .border(1.dp, colors.lineStrong, CircleShape)
                            .clickable(role = Role.Button) { onRemoveEdge(edge.id) }
                            .semantics { contentDescription = removeLinkLabel },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(AppIcon.X, size = 11.dp, tint = colors.mute, strokeWidth = 2.dp)
                    }
                }
            }
        }

        overlay()
    }
}

@Composable
private fun NodeCard(
    node: GraphNode,
    title: String,
    stepNumber: Int,
    selected: Boolean,
    hasIssue: Boolean,
    run: RunTone?,
    linking: PortRef?,
    liveTarget: Boolean,
    onTap: () -> Unit,
    onDragStart: () -> Unit,
    onDrag: (Float, Float) -> Unit,
    onRemove: () -> Unit,
    onPortTap: (String) -> Unit,
    onPortDragStart: (String) -> Unit,
    onPortDrag: (Float, Float) -> Unit,
    onPortDragEnd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    val shape = RoundedCornerShape(12.dp)
    val currentDragStart by rememberUpdatedState(onDragStart)
    val currentDrag by rememberUpdatedState(onDrag)
    val border = when {
        selected -> colors.accent
        run == RunTone.Bad -> colors.bad
        run == RunTone.Running -> colors.accent
        run == RunTone.Ok -> colors.ok.copy(alpha = 0.65f)
        hasIssue -> colors.warn.copy(alpha = 0.7f)
        else -> colors.lineStrong
    }
    Box(modifier = modifier.width((NODE_WIDTH + PORT_PAD * 2).dp)) {
        Column(
            modifier = Modifier
                .padding(horizontal = PORT_PAD.dp)
                .width(NODE_WIDTH.dp)
                .height(nodeHeight(node.kind).dp)
                .shadow(3.dp, shape, clip = false, ambientColor = Color(0x1414121A), spotColor = Color(0x1414121A))
                .then(
                    when {
                        selected -> Modifier.border(2.dp, colors.accent, shape)
                        run == RunTone.Bad -> Modifier.border(2.dp, colors.badSoft, shape)
                        liveTarget -> Modifier.border(2.dp, colors.ok, shape)
                        else -> Modifier
                    },
                )
                .clip(shape)
                .background(colors.card)
                .border(1.dp, border, shape)
                .pointerInput(node.id) {
                    detectDragGestures(
                        onDragStart = { currentDragStart() },
                        onDrag = { change, amount ->
                            change.consume()
                            currentDrag(amount.x / density, amount.y / density)
                        },
                    )
                }
                .clickable(role = Role.Button, onClick = onTap)
                .padding(start = 12.dp, end = 6.dp, top = 10.dp, bottom = 8.dp),
        ) {
            NodeHeader(node, title, stepNumber, run, onRemove)
            when (node.kind) {
                NodeKind.Branch -> {
                    Spacer(Modifier.height(6.dp))
                    BranchRow(label = t(S.BuilderIf), value = node.data.left, port = t(S.BuilderYes), portColor = colors.ok)
                    BranchRow(label = node.data.op, value = node.data.right, port = t(S.BuilderNo), portColor = colors.bad)
                }
                else -> {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = previewLine(node),
                        color = colors.faint,
                        fontSize = 10.5.sp,
                        lineHeight = 16.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(end = 6.dp),
                    )
                }
            }
        }

        if (hasInputPort(node.kind)) {
            Port(
                active = linking != null && linking.nodeId != node.id || liveTarget,
                accept = liveTarget,
                label = t(S.BuilderLinkFrom, title),
                modifier = Modifier.offset(x = 0.dp, y = (PORT_MAIN_Y - PORT_PAD).dp),
                onTap = onTap,
            )
        }
        outputPorts(node.kind).forEach { handle ->
            val y = when (handle) {
                PORT_YES -> PORT_YES_Y
                PORT_NO -> PORT_NO_Y
                else -> PORT_MAIN_Y
            }
            Port(
                active = linking == PortRef(node.id, handle),
                accept = false,
                label = t(S.BuilderLinkFrom, title),
                modifier = Modifier.offset(x = NODE_WIDTH.dp, y = (y - PORT_PAD).dp),
                onTap = { onPortTap(handle) },
                onDragStart = { onPortDragStart(handle) },
                onDrag = onPortDrag,
                onDragEnd = onPortDragEnd,
            )
        }
    }
}

@Composable
private fun NodeHeader(node: GraphNode, title: String, stepNumber: Int, run: RunTone?, onRemove: () -> Unit) {
    val colors = LocalAppColors.current
    Row(
        modifier = Modifier.fillMaxWidth().height(28.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val (badgeBg, badgeFg, badgeText) = when (node.kind) {
            NodeKind.Trigger -> Triple(colors.accent, colors.onAccent, "1")
            NodeKind.Branch -> Triple(colors.warnSoft, colors.warn, "?")
            else -> Triple(colors.fill, colors.mute, "$stepNumber")
        }
        Box(
            modifier = Modifier.size(20.dp).clip(RoundedCornerShape(6.dp)).background(badgeBg),
            contentAlignment = Alignment.Center,
        ) {
            Text(badgeText, color = badgeFg, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
        }
        NodeMark(node, 24.dp)
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                color = colors.ink,
                fontSize = 12.5.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = when (node.kind) {
                    NodeKind.Trigger, NodeKind.Action ->
                        "${kindLabel(node.kind)} · ${node.data.appId.ifBlank { t(S.CommonNoService) }}"
                    else -> kindLabel(node.kind)
                },
                color = colors.mute,
                fontSize = 10.5.sp,
                lineHeight = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        run?.let { StatusMark(it) }
        if (node.kind != NodeKind.Trigger) {
            IconButton(icon = AppIcon.X, label = t(S.BuilderRemoveStep), onClick = onRemove, size = 24.dp, iconSize = 13.dp)
        } else {
            Spacer(Modifier.width(6.dp))
        }
    }
}

@Composable
private fun BranchRow(label: String, value: String, port: String, portColor: Color) {
    val colors = LocalAppColors.current
    Row(
        modifier = Modifier.fillMaxWidth().height(24.dp).padding(end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = "$label ",
            color = colors.faint,
            fontSize = 10.5.sp,
            fontFamily = FontFamily.Monospace,
            maxLines = 1,
        )
        Text(
            text = value.ifBlank { "…" },
            color = colors.ink,
            fontSize = 10.5.sp,
            fontFamily = FontFamily.Monospace,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(port, color = portColor, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 6.dp))
    }
}

@Composable
internal fun StatusMark(tone: RunTone) {
    val colors = LocalAppColors.current
    when (tone) {
        RunTone.Ok -> Icon(AppIcon.Check, size = 13.dp, tint = colors.ok, strokeWidth = 2.dp)
        RunTone.Bad -> Icon(AppIcon.X, size = 13.dp, tint = colors.bad, strokeWidth = 2.dp)
        RunTone.Running -> Box(Modifier.size(7.dp).clip(CircleShape).background(colors.faint))
    }
}

@Composable
internal fun NodeMark(node: GraphNode, size: androidx.compose.ui.unit.Dp) {
    val colors = LocalAppColors.current
    when (node.kind) {
        NodeKind.Trigger, NodeKind.Action -> {
            val service = Service.from(node.data.appId)
            ServiceIcon(icon = service.icon, tint = service.tint, size = size)
        }
        else -> {
            val (bg, fg, icon) = kindStyle(colors, node.kind)
            Box(
                modifier = Modifier.size(size).clip(RoundedCornerShape(size * 0.33f)).background(bg),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, size = size * 0.54f, tint = fg, strokeWidth = 1.8.dp)
            }
        }
    }
}

internal fun kindStyle(colors: AppColors, kind: NodeKind): Triple<Color, Color, AppIcon> = when (kind) {
    NodeKind.Branch -> Triple(colors.warnSoft, colors.warn, AppIcon.Split)
    NodeKind.Filter -> Triple(colors.warnSoft, colors.warn, AppIcon.Filter)
    NodeKind.Loop -> Triple(colors.okSoft, colors.ok, AppIcon.Refresh)
    NodeKind.Delay -> Triple(colors.fill, colors.mute, AppIcon.Clock)
    NodeKind.Action -> Triple(colors.fill, colors.mute, AppIcon.Bolt)
    NodeKind.Trigger -> Triple(colors.accentSoft, colors.accent, AppIcon.Bolt)
}

@Composable
internal fun kindLabel(kind: NodeKind): String = t(
    when (kind) {
        NodeKind.Trigger -> S.BuilderKindTrigger
        NodeKind.Action -> S.BuilderKindAction
        NodeKind.Branch -> S.BuilderKindBranch
        NodeKind.Filter -> S.BuilderKindFilter
        NodeKind.Loop -> S.BuilderKindLoop
        NodeKind.Delay -> S.BuilderKindDelay
    },
)

@Composable
private fun previewLine(node: GraphNode): String {
    val data = node.data
    val notConfigured = t(S.CommonNotConfigured)
    return when (node.kind) {
        NodeKind.Trigger -> data.key.ifBlank { t(S.BuilderChooseTrigger) }
        NodeKind.Action -> data.inputs.values.firstOrNull { it.isNotBlank() }?.take(42) ?: data.key.ifBlank { notConfigured }
        NodeKind.Filter -> if (data.left.isBlank()) notConfigured else "${data.left} ${data.op} ${data.right}"
        NodeKind.Loop -> data.items.ifBlank { notConfigured }
        NodeKind.Delay -> data.forMs.ifBlank { null }?.let { "$it ms" } ?: notConfigured
        NodeKind.Branch -> ""
    }
}

@Composable
private fun Port(
    active: Boolean,
    accept: Boolean,
    label: String,
    modifier: Modifier,
    onTap: () -> Unit,
    onDragStart: (() -> Unit)? = null,
    onDrag: (Float, Float) -> Unit = { _, _ -> },
    onDragEnd: () -> Unit = {},
) {
    val colors = LocalAppColors.current
    val currentStart by rememberUpdatedState(onDragStart)
    val currentDrag by rememberUpdatedState(onDrag)
    val currentEnd by rememberUpdatedState(onDragEnd)
    Box(
        modifier = modifier
            .size((PORT_PAD * 2).dp)
            .then(
                if (onDragStart != null) {
                    Modifier.pointerInput(Unit) {
                        detectDragGestures(
                            onDragStart = { currentStart?.invoke() },
                            onDrag = { change, amount ->
                                change.consume()
                                currentDrag(amount.x / density, amount.y / density)
                            },
                            onDragEnd = { currentEnd() },
                            onDragCancel = { currentEnd() },
                        )
                    }
                } else {
                    Modifier
                },
            )
            .clickable(role = Role.Button, onClick = onTap)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(if (accept) 17.dp else if (active) 16.dp else 14.dp)
                .clip(CircleShape)
                .background(
                    when {
                        accept -> colors.okSoft
                        active -> colors.accentSoft
                        else -> colors.card
                    },
                )
                .border(
                    2.5.dp,
                    when {
                        accept -> colors.ok
                        active -> colors.accent
                        else -> colors.lineStrong
                    },
                    CircleShape,
                ),
        )
    }
}

@Composable
internal fun CanvasToolbar(
    zoom: Float,
    onAdd: () -> Unit,
    onZoomOut: () -> Unit,
    onReset: () -> Unit,
    onZoomIn: () -> Unit,
    onFit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    val resetLabel = t(S.BuilderResetZoom)
    Row(
        modifier = modifier
            .shadow(4.dp, RoundedCornerShape(11.dp), clip = false)
            .clip(RoundedCornerShape(11.dp))
            .background(colors.card)
            .border(1.dp, colors.line, RoundedCornerShape(11.dp))
            .padding(4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        IconButton(icon = AppIcon.Plus, label = t(S.BuilderAddStep), onClick = onAdd, iconSize = 15.dp)
        Box(Modifier.padding(horizontal = 2.dp).width(1.dp).height(16.dp).background(colors.line))
        IconButton(icon = AppIcon.ZoomOut, label = t(S.BuilderZoomOut), onClick = onZoomOut, iconSize = 15.dp)
        Box(
            modifier = Modifier
                .height(30.dp)
                .clip(RoundedCornerShape(8.dp))
                .clickable(role = Role.Button, onClick = onReset)
                .semantics { contentDescription = resetLabel }
                .padding(horizontal = 6.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text("${(zoom * 100).roundToInt()}%", color = colors.ink, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        }
        IconButton(icon = AppIcon.ZoomIn, label = t(S.BuilderZoomIn), onClick = onZoomIn, iconSize = 15.dp)
        IconButton(icon = AppIcon.Fit, label = t(S.BuilderFitView), onClick = onFit, iconSize = 15.dp)
    }
}

@Composable
internal fun MiniMap(
    graph: BuilderGraph,
    viewport: Viewport,
    canvasSize: IntSize,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    val density = LocalDensity.current.density
    Canvas(
        modifier = modifier
            .size(width = 150.dp, height = 100.dp)
            .shadow(4.dp, RoundedCornerShape(10.dp), clip = false)
            .clip(RoundedCornerShape(10.dp))
            .background(colors.card)
            .border(1.dp, colors.line, RoundedCornerShape(10.dp)),
    ) {
        if (graph.nodes.isEmpty() || canvasSize.width == 0) return@Canvas
        val scale = viewport.zoom * density
        val view = Rect(
            -viewport.panX / scale,
            -viewport.panY / scale,
            (canvasSize.width - viewport.panX) / scale,
            (canvasSize.height - viewport.panY) / scale,
        )
        var bounds = view
        graph.nodes.forEach { node ->
            bounds = Rect(
                min(bounds.left, node.x),
                min(bounds.top, node.y),
                max(bounds.right, node.x + NODE_WIDTH),
                max(bounds.bottom, node.y + nodeHeight(node.kind)),
            )
        }
        val pad = 8f * density
        val fit = min((size.width - pad * 2) / bounds.width, (size.height - pad * 2) / bounds.height)
        val originX = (size.width - bounds.width * fit) / 2f - bounds.left * fit
        val originY = (size.height - bounds.height * fit) / 2f - bounds.top * fit
        fun map(x: Float, y: Float) = Offset(originX + x * fit, originY + y * fit)
        graph.nodes.forEach { node ->
            drawRoundRect(
                color = colors.accent,
                topLeft = map(node.x, node.y),
                size = Size(NODE_WIDTH * fit, nodeHeight(node.kind) * fit),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(2f * density),
            )
        }
        val topLeft = map(view.left, view.top)
        val mask = Path().apply {
            fillType = PathFillType.EvenOdd
            addRect(Rect(Offset.Zero, size))
            addRect(Rect(topLeft, Size(view.width * fit, view.height * fit)))
        }
        drawPath(mask, Color.Black.copy(alpha = 0.08f))
    }
}
