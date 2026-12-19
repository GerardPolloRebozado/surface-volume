package org.surfacevolume.surface.screens.dashboard

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.CatalogueAuth
import org.surfacevolume.core.CatalogueField
import org.surfacevolume.surface.i18n.S

class BuilderGraphTest {
    private val saved: JsonObject = Json.parseToJsonElement(
        """
        {
          "trigger": {"id": "trigger", "appId": "mastodon", "triggerKey": "new_notification", "credentialId": "c1",
                      "inputs": {"intervalSec": 120, "types": ["mention", "status"]}},
          "nodes": [
            {"id": "check", "type": "branch", "name": "Is long",
             "paths": [{"name": "yes", "conditions": [[{"left": "{{ trigger.statusContent }}", "op": "contains", "right": "hi"}]]},
                       {"name": "no", "conditions": []}]},
            {"id": "reply", "type": "action", "appId": "mastodon", "actionKey": "post_status", "credentialId": "c1",
             "inputs": {"status": "Thanks"}, "onError": {"strategy": "retry", "maxRetries": 4, "multiplier": 1.5}},
            {"id": "wait", "type": "delay", "forMs": 2500}
          ],
          "links": [
            {"id": "l0", "from": "trigger", "to": "check"},
            {"id": "l1", "from": "check", "fromPath": "yes", "to": "reply"},
            {"id": "l2", "from": "check", "fromPath": "no", "to": "wait"}
          ]
        }
        """.trimIndent(),
    ).jsonObject

    private fun graph(): BuilderGraph = BuilderGraph.fromWorkflow(
        saved["trigger"],
        saved["nodes"]!!.jsonArray.toList(),
        saved["links"]!!.jsonArray.toList(),
    )

    private val mastodon = AppCatalogueEntry(
        id = "mastodon",
        name = "Mastodon",
        auth = CatalogueAuth("token"),
        triggers = mapOf("new_notification" to "New notification"),
        actions = mapOf("post_status" to "Post status"),
        triggerOutputs = mapOf("new_notification" to listOf(CatalogueField("account", "Account", "string"))),
        actionOutputs = mapOf("post_status" to listOf(CatalogueField("url", "URL", "string"))),
    )

    @Test
    fun parsesEveryNodeKindFromASavedWorkflow() {
        val graph = graph()
        assertEquals(listOf("trigger", "check", "reply", "wait"), graph.nodes.map { it.id })
        assertEquals(NodeKind.Branch, graph.node("check")!!.kind)
        assertEquals("contains", graph.node("check")!!.data.op)
        assertEquals("{{ trigger.statusContent }}", graph.node("check")!!.data.left)
        assertEquals("mention,status", graph.node("trigger")!!.data.inputs["types"])
        assertEquals("120", graph.node("trigger")!!.data.inputs["intervalSec"])
        assertEquals(ErrorChoice.Retry, graph.node("reply")!!.data.onError)
        assertEquals("4", graph.node("reply")!!.data.maxRetries)
        assertEquals("2500", graph.node("wait")!!.data.forMs)
        assertEquals(listOf(PORT_OUT, PORT_YES, PORT_NO), graph.edges.map { it.sourceHandle })
    }

    @Test
    fun definitionRoundTripsTheSavedGraph() {
        val definition = graph().definition()
        val trigger = definition["trigger"]!!.jsonObject
        assertEquals("120", trigger["inputs"]!!.jsonObject["intervalSec"]!!.jsonPrimitive.content)
        assertEquals(listOf("mention", "status"), trigger["inputs"]!!.jsonObject["types"]!!.jsonArray.map { it.jsonPrimitive.content })

        val nodes = definition["nodes"]!!.jsonArray.map { it.jsonObject }
        val branch = nodes.first { it.text("id") == "check" }
        val firstCondition = branch["paths"]!!.jsonArray[0].jsonObject["conditions"]!!.jsonArray[0].jsonArray[0].jsonObject
        assertEquals("contains", firstCondition.text("op"))
        assertEquals(JsonArray(emptyList()), branch["paths"]!!.jsonArray[1].jsonObject["conditions"])

        val reply = nodes.first { it.text("id") == "reply" }
        assertEquals("retry", reply["onError"]!!.jsonObject.text("strategy"))
        assertEquals("4", reply["onError"]!!.jsonObject.text("maxRetries"))
        assertEquals("1.5", reply["onError"]!!.jsonObject.text("multiplier"))
        assertEquals("Thanks", reply["inputs"]!!.jsonObject.text("status"))

        val wait = nodes.first { it.text("id") == "wait" }
        assertNull(wait["onError"])
        assertEquals("2500", wait.text("forMs"))

        val links = definition["links"]!!.jsonArray.map { it.jsonObject }
        assertNull(links[0]["fromPath"])
        assertEquals(listOf("yes", "no"), links.drop(1).map { it.text("fromPath") })

        val reparsed = BuilderGraph.fromWorkflow(definition["trigger"], definition["nodes"]!!.jsonArray, definition["links"]!!.jsonArray)
        assertEquals(graph().nodes.map { it.data }, reparsed.nodes.map { it.data })
    }

    @Test
    fun aCompleteGraphHasNoIssues() {
        assertEquals(emptyList(), graph().issues(listOf(mastodon)))
    }

    @Test
    fun issuesMatchTheWebRules() {
        val broken = graph()
            .patch(TRIGGER_ID) { it.copy(credentialId = "") }
            .removeEdge("l2")
            .add(NodeKind.Action, "orphan")
        val issues = broken.issues(listOf(mastodon))
        assertTrue(BuilderIssue(TRIGGER_ID, S.BuilderIssueTriggerConnection) in issues)
        assertTrue(BuilderIssue("check", S.BuilderIssueNoPort) in issues)
        assertTrue(BuilderIssue("wait", S.BuilderIssueUnlinked) in issues)
        assertTrue(BuilderIssue("orphan", S.BuilderIssueActionMissing) in issues)
        assertTrue(BuilderIssue("orphan", S.BuilderIssueUnlinked) in issues)

        val empty = BuilderGraph.empty().issues(listOf(mastodon))
        assertEquals(listOf(S.BuilderIssueTriggerMissing, S.BuilderIssueNoSteps), empty.map { it.message })
    }

    @Test
    fun connectRejectsInvalidLinks() {
        val graph = graph()
        assertEquals(graph, graph.connect("reply", PORT_OUT, TRIGGER_ID))
        assertEquals(graph, graph.connect("reply", PORT_OUT, "reply"))
        assertEquals(graph, graph.connect("check", PORT_OUT, "wait"))
        assertEquals(graph, graph.connect(TRIGGER_ID, PORT_OUT, "check"))
        val linked = graph.connect("reply", PORT_OUT, "wait")
        assertEquals(graph.edges.size + 1, linked.edges.size)
    }

    @Test
    fun removingAStepDropsItsLinksButTheTriggerStays() {
        val graph = graph().remove("check")
        assertFalse(graph.edges.any { it.source == "check" || it.target == "check" })
        assertEquals(graph, graph.remove(TRIGGER_ID))
    }

    @Test
    fun upstreamIncludesEveryAncestorAndTheirOutputs() {
        val graph = graph().add(NodeKind.Action, "last").connect("reply", PORT_OUT, "last")
        assertEquals(listOf("trigger", "check", "reply"), graph.upstreamOf("last").map { it.id })
        assertEquals(listOf("account"), outputsOf(mastodon, graph.node(TRIGGER_ID)).map { it.key })
        assertEquals(listOf("url"), outputsOf(mastodon, graph.node("reply")).map { it.key })
        assertEquals(emptyList(), outputsOf(mastodon, graph.node("check")))
    }

    @Test
    fun instanceOutputsAcceptCommaListsAndJson() {
        assertEquals(listOf("a", "b"), instanceOutputs("a, b").map { it.key })
        val typed = instanceOutputs("""[{"key":"n","type":"number","description":"Count"}]""").single()
        assertEquals(Triple("n", "number", "Count"), Triple(typed.key, typed.type, typed.label))
        assertEquals(emptyList(), instanceOutputs("{{ trigger.fields }}"))
        assertEquals(emptyList(), instanceOutputs("[not json"))
    }

    @Test
    fun newStepsGetDefaultsTheServerAccepts() {
        val definition = BuilderGraph.empty().add(NodeKind.Loop, "loop-1").add(NodeKind.Delay, "delay-1").definition()
        val nodes = definition["nodes"]!!.jsonArray.map { it.jsonObject }
        assertEquals("trigger.items", nodes[0].text("items"))
        assertEquals("1000", nodes[1].text("forMs"))
        assertEquals("60", definition["trigger"]!!.jsonObject["inputs"]!!.jsonObject.text("intervalSec"))
    }

    private fun JsonObject.text(key: String): String? = (this[key] as JsonElement?)?.jsonPrimitive?.content
}
