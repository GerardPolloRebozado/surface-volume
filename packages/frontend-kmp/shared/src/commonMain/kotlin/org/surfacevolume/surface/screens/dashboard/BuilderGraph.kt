package org.surfacevolume.surface.screens.dashboard

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.CatalogueField
import org.surfacevolume.surface.i18n.S

enum class NodeKind(val wire: String) {
    Trigger("trigger"),
    Action("action"),
    Branch("branch"),
    Filter("filter"),
    Loop("loop"),
    Delay("delay");

    companion object {
        fun of(wire: String?): NodeKind? = entries.firstOrNull { it.wire == wire }
    }
}

enum class ErrorChoice(val wire: String) {
    Stop("stop"),
    Continue("continue"),
    Retry("retry");

    companion object {
        fun of(wire: String?): ErrorChoice = entries.firstOrNull { it.wire == wire } ?: Stop
    }
}

val CONDITION_OPS: List<String> = listOf("eq", "neq", "gt", "lt", "contains", "exists", "not_exists", "regex")

const val PORT_OUT = "out"
const val PORT_YES = "yes"
const val PORT_NO = "no"
const val TRIGGER_ID = "trigger"

data class NodeData(
    val name: String = "",
    val appId: String = "",
    val key: String = "",
    val credentialId: String = "",
    val inputs: Map<String, String> = emptyMap(),
    val left: String = "",
    val op: String = "gt",
    val right: String = "",
    val items: String = "",
    val forMs: String = "1000",
    val onError: ErrorChoice = ErrorChoice.Stop,
    val maxRetries: String = "",
    val baseDelayMs: String = "",
    val maxDelayMs: String = "",
    val multiplier: String = "",
)

data class GraphNode(
    val id: String,
    val kind: NodeKind,
    val x: Float,
    val y: Float,
    val data: NodeData = NodeData(),
)

data class GraphEdge(
    val id: String,
    val source: String,
    val sourceHandle: String,
    val target: String,
)

data class BuilderIssue(val nodeId: String, val message: S)

data class BuilderGraph(
    val nodes: List<GraphNode>,
    val edges: List<GraphEdge>,
) {
    fun node(id: String): GraphNode? = nodes.firstOrNull { it.id == id }

    fun patch(id: String, transform: (NodeData) -> NodeData): BuilderGraph =
        copy(nodes = nodes.map { if (it.id == id) it.copy(data = transform(it.data)) else it })

    fun move(id: String, dx: Float, dy: Float): BuilderGraph =
        copy(nodes = nodes.map { if (it.id == id) it.copy(x = it.x + dx, y = it.y + dy) else it })

    fun remove(id: String): BuilderGraph {
        if (id == TRIGGER_ID) return this
        return BuilderGraph(
            nodes = nodes.filterNot { it.id == id },
            edges = edges.filterNot { it.source == id || it.target == id },
        )
    }

    fun removeEdge(edgeId: String): BuilderGraph = copy(edges = edges.filterNot { it.id == edgeId })

    fun add(kind: NodeKind, id: String): BuilderGraph {
        val last = nodes.lastOrNull()
        val node = GraphNode(id = id, kind = kind, x = (last?.x ?: 60f) + 300f, y = last?.y ?: 180f)
        return copy(nodes = nodes + node)
    }

    fun connect(source: String, sourceHandle: String, target: String): BuilderGraph {
        val from = node(source) ?: return this
        val to = node(target) ?: return this
        if (source == target || to.kind == NodeKind.Trigger) return this
        if (sourceHandle !in outputPorts(from.kind)) return this
        if (edges.any { it.source == source && it.sourceHandle == sourceHandle && it.target == target }) return this
        val id = "edge-$source-$sourceHandle-$target"
        return copy(edges = edges + GraphEdge(id, source, sourceHandle, target))
    }

    fun upstreamOf(id: String): List<GraphNode> {
        val seen = mutableSetOf(id)
        val queue = ArrayDeque(listOf(id))
        while (queue.isNotEmpty()) {
            val current = queue.removeFirst()
            edges.filter { it.target == current && it.source !in seen }.forEach {
                seen += it.source
                queue += it.source
            }
        }
        return nodes.filter { it.id in seen && it.id != id }
    }

    fun issues(apps: List<AppCatalogueEntry>): List<BuilderIssue> {
        val found = mutableListOf<BuilderIssue>()
        fun needsConnection(appId: String) = apps.firstOrNull { it.id == appId }?.auth?.type != "none"
        val trigger = nodes.firstOrNull { it.kind == NodeKind.Trigger }
        if (trigger == null || trigger.data.appId.isBlank() || trigger.data.key.isBlank()) {
            found += BuilderIssue(TRIGGER_ID, S.BuilderIssueTriggerMissing)
        } else if (needsConnection(trigger.data.appId) && trigger.data.credentialId.isBlank()) {
            found += BuilderIssue(TRIGGER_ID, S.BuilderIssueTriggerConnection)
        }
        val steps = nodes.filter { it.kind != NodeKind.Trigger }
        steps.forEach { node ->
            if (node.kind == NodeKind.Action) {
                if (node.data.appId.isBlank() || node.data.key.isBlank()) {
                    found += BuilderIssue(node.id, S.BuilderIssueActionMissing)
                } else if (needsConnection(node.data.appId) && node.data.credentialId.isBlank()) {
                    found += BuilderIssue(node.id, S.BuilderIssueActionConnection)
                }
            }
            if (node.kind == NodeKind.Branch) {
                val outgoing = edges.filter { it.source == node.id }
                if (outgoing.none { it.sourceHandle == PORT_YES }) found += BuilderIssue(node.id, S.BuilderIssueYesPort)
                if (outgoing.none { it.sourceHandle == PORT_NO }) found += BuilderIssue(node.id, S.BuilderIssueNoPort)
            }
            if (edges.none { it.target == node.id }) found += BuilderIssue(node.id, S.BuilderIssueUnlinked)
        }
        if (steps.isEmpty()) found += BuilderIssue(TRIGGER_ID, S.BuilderIssueNoSteps)
        return found
    }

    fun definition(): JsonObject {
        val trigger = nodes.firstOrNull { it.kind == NodeKind.Trigger }?.data ?: NodeData()
        return buildJsonObject {
            put("trigger", triggerJson(trigger))
            put("nodes", JsonArray(nodes.filter { it.kind != NodeKind.Trigger }.map(::nodeJson)))
            put(
                "links",
                JsonArray(
                    edges.mapIndexed { index, edge ->
                        buildJsonObject {
                            put("id", "link-$index")
                            put("from", edge.source)
                            if (edge.sourceHandle == PORT_YES || edge.sourceHandle == PORT_NO) put("fromPath", edge.sourceHandle)
                            put("to", edge.target)
                        }
                    },
                ),
            )
        }
    }

    companion object {
        fun empty(): BuilderGraph =
            BuilderGraph(listOf(GraphNode(TRIGGER_ID, NodeKind.Trigger, 60f, 180f)), emptyList())

        fun fromWorkflow(trigger: JsonElement?, nodes: List<JsonElement>, links: List<JsonElement>): BuilderGraph {
            val triggerObject = trigger as? JsonObject
            val graphNodes = mutableListOf(
                GraphNode(
                    id = TRIGGER_ID,
                    kind = NodeKind.Trigger,
                    x = 60f,
                    y = 180f,
                    data = NodeData(
                        appId = triggerObject.text("appId"),
                        key = triggerObject.text("triggerKey"),
                        credentialId = triggerObject.text("credentialId"),
                        inputs = inputStrings(triggerObject?.get("inputs")),
                    ),
                ),
            )
            nodes.mapNotNull { it as? JsonObject }.forEach { node ->
                val kind = NodeKind.of(node.text("type")) ?: return@forEach
                if (kind == NodeKind.Trigger) return@forEach
                val onError = node["onError"] as? JsonObject
                val base = NodeData(
                    name = node.text("name"),
                    onError = ErrorChoice.of(onError.text("strategy").ifBlank { null }),
                    maxRetries = onError.text("maxRetries"),
                    baseDelayMs = onError.text("baseDelayMs"),
                    maxDelayMs = onError.text("maxDelayMs"),
                    multiplier = onError.text("multiplier"),
                )
                val data = when (kind) {
                    NodeKind.Action -> base.copy(
                        appId = node.text("appId"),
                        key = node.text("actionKey"),
                        credentialId = node.text("credentialId"),
                        inputs = inputStrings(node["inputs"]),
                    )
                    NodeKind.Branch -> base.withCondition(
                        (node["paths"] as? JsonArray)?.firstOrNull()?.let { (it as? JsonObject)?.get("conditions") },
                    )
                    NodeKind.Filter -> base.withCondition(node["conditions"])
                    NodeKind.Loop -> base.copy(items = node.text("items"))
                    NodeKind.Delay -> base.copy(forMs = node.text("forMs").ifBlank { "1000" })
                    NodeKind.Trigger -> base
                }
                val id = node.text("id").ifBlank { "${kind.wire}-${graphNodes.size}" }
                graphNodes += GraphNode(id, kind, 400f + graphNodes.size * 290f, 180f, data)
            }
            val edges = links.mapNotNull { it as? JsonObject }.mapIndexed { index, link ->
                val path = link.text("fromPath")
                GraphEdge(
                    id = link.text("id").ifBlank { "edge-$index" },
                    source = link.text("from"),
                    sourceHandle = if (path == PORT_YES || path == PORT_NO) path else PORT_OUT,
                    target = link.text("to"),
                )
            }
            return BuilderGraph(graphNodes, edges)
        }
    }
}

fun outputPorts(kind: NodeKind): List<String> = when (kind) {
    NodeKind.Branch -> listOf(PORT_YES, PORT_NO)
    else -> listOf(PORT_OUT)
}

fun hasInputPort(kind: NodeKind): Boolean = kind != NodeKind.Trigger

fun fieldsOf(app: AppCatalogueEntry?, node: GraphNode?): List<CatalogueField> {
    if (app == null || node == null) return emptyList()
    return if (node.kind == NodeKind.Trigger) {
        app.triggerFields[node.data.key].orEmpty()
    } else {
        app.actionFields[node.data.key].orEmpty()
    }
}

fun outputsOf(app: AppCatalogueEntry?, node: GraphNode?): List<CatalogueField> {
    if (app == null || node == null) return emptyList()
    if (node.kind == NodeKind.Trigger) return app.triggerOutputs[node.data.key].orEmpty()
    if (node.kind != NodeKind.Action) return emptyList()
    val fixed = app.actionOutputs[node.data.key].orEmpty()
    val from = app.actionInstanceOutputs[node.data.key] ?: return fixed
    return instanceOutputs(node.data.inputs[from]) + fixed
}

private val INSTANCE_TYPES = mapOf("string" to "string", "number" to "number", "boolean" to "boolean", "list" to "json")

fun instanceOutputs(raw: String?): List<CatalogueField> {
    val text = raw.orEmpty().trim()
    if (text.isEmpty() || text.contains("{{")) return emptyList()
    val items: List<JsonElement> = if (text.startsWith("[")) {
        runCatching { kotlinx.serialization.json.Json.parseToJsonElement(text).jsonArray.toList() }.getOrNull()
            ?: return emptyList()
    } else {
        text.split(',').map { it.trim() }.filter { it.isNotEmpty() }.map(::JsonPrimitive)
    }
    return items.mapNotNull { item ->
        when (item) {
            is JsonPrimitive -> item.contentOrNull?.takeIf { it.isNotBlank() }?.let { CatalogueField(it, it, "string") }
            is JsonObject -> {
                val key = item.text("key").takeIf { it.isNotBlank() } ?: return@mapNotNull null
                val type = INSTANCE_TYPES[item.text("type")] ?: "string"
                val label = item.text("description").ifBlank { key }
                CatalogueField(key, label, type)
            }
            else -> null
        }
    }
}

fun stepTone(status: String): RunTone = when (status) {
    "succeeded" -> RunTone.Ok
    "failed", "cancelled" -> RunTone.Bad
    else -> RunTone.Running
}

enum class RunTone { Ok, Bad, Running }

private fun triggerJson(data: NodeData): JsonObject = buildJsonObject {
    put("id", TRIGGER_ID)
    put("appId", data.appId)
    put("triggerKey", data.key)
    if (data.credentialId.isNotBlank()) put("credentialId", data.credentialId)
    put(
        "inputs",
        buildJsonObject {
            data.inputs.forEach { (key, value) -> put(key, value) }
            put("intervalSec", data.inputs["intervalSec"]?.trim()?.toIntOrNull()?.takeIf { it > 0 } ?: 60)
            if (data.key == "new_notification") {
                putJsonArray("types") {
                    data.inputs["types"].orEmpty().ifBlank { "mention,status" }
                        .split(',').map { it.trim() }.filter { it.isNotEmpty() }
                        .forEach { add(JsonPrimitive(it)) }
                }
            }
        },
    )
}

private fun nodeJson(node: GraphNode): JsonObject = buildJsonObject {
    val data = node.data
    put("id", node.id)
    put("name", data.name)
    errorJson(data)?.let { put("onError", it) }
    put("type", node.kind.wire)
    when (node.kind) {
        NodeKind.Branch -> put(
            "paths",
            buildJsonArray {
                add(
                    buildJsonObject {
                        put("name", PORT_YES)
                        put("conditions", buildJsonArray { add(buildJsonArray { add(conditionJson(data)) }) })
                    },
                )
                add(
                    buildJsonObject {
                        put("name", PORT_NO)
                        put("conditions", JsonArray(emptyList()))
                    },
                )
            },
        )
        NodeKind.Filter -> put("conditions", buildJsonArray { add(buildJsonArray { add(conditionJson(data)) }) })
        NodeKind.Loop -> put("items", data.items.ifBlank { "trigger.items" })
        NodeKind.Delay -> put("forMs", data.forMs.trim().toLongOrNull()?.takeIf { it > 0 } ?: 1000L)
        NodeKind.Action, NodeKind.Trigger -> {
            put("appId", data.appId)
            put("actionKey", data.key)
            if (data.credentialId.isNotBlank()) put("credentialId", data.credentialId)
            put("inputs", buildJsonObject { data.inputs.forEach { (key, value) -> put(key, value) } })
        }
    }
}

private fun conditionJson(data: NodeData): JsonObject = buildJsonObject {
    put("left", data.left.ifBlank { "value" })
    put("op", data.op)
    put("right", data.right)
}

private fun errorJson(data: NodeData): JsonObject? = when (data.onError) {
    ErrorChoice.Stop -> null
    ErrorChoice.Continue -> buildJsonObject { put("strategy", "continue") }
    ErrorChoice.Retry -> buildJsonObject {
        put("strategy", "retry")
        data.maxRetries.trim().toIntOrNull()?.let { put("maxRetries", it) }
        data.baseDelayMs.trim().toLongOrNull()?.let { put("baseDelayMs", it) }
        data.maxDelayMs.trim().toLongOrNull()?.let { put("maxDelayMs", it) }
        data.multiplier.trim().toDoubleOrNull()?.let { put("multiplier", it) }
    }
}

private fun NodeData.withCondition(groups: JsonElement?): NodeData {
    val first = ((groups as? JsonArray)?.firstOrNull() as? JsonArray)?.firstOrNull() as? JsonObject
        ?: return this
    return copy(
        left = first.text("left"),
        op = first.text("op").takeIf { it in CONDITION_OPS } ?: "gt",
        right = first.text("right"),
    )
}

private fun JsonObject?.text(key: String): String {
    val value = this?.get(key) ?: return ""
    return when (value) {
        is JsonNull -> ""
        is JsonPrimitive -> value.contentOrNull.orEmpty()
        else -> value.toString()
    }
}

private fun inputStrings(element: JsonElement?): Map<String, String> {
    val inputs = element as? JsonObject ?: return emptyMap()
    return inputs.mapNotNull { (key, value) ->
        when (value) {
            is JsonNull -> null
            is JsonArray -> key to value.joinToString(",") { item ->
                (item as? JsonPrimitive)?.contentOrNull ?: item.toString()
            }
            is JsonPrimitive -> key to value.content
            is JsonObject -> key to value.toString()
        }
    }.toMap()
}
