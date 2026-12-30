package org.surfacevolume.surface

import java.io.File
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AccessibilitySourceTest {
    private val root = File("src/commonMain/kotlin/org/surfacevolume/surface")

    private fun read(relative: String): String = File(root, relative).readText()

    @Test
    fun faintTokensMeetTheAuditedReplacement() {
        val theme = read("Theme.kt")
        assertTrue(theme.contains("faint = Color(0xFF5F5D66)"))
        assertTrue(theme.contains("faint = Color(0xFF9A97A1)"))
        assertFalse(theme.contains("faint = Color(0xFF8B8992)"))
    }

    @Test
    fun registerAnnouncesTitleErrorsAndPasswordState() {
        val register = read("screens/RegisterScreen.kt")
        assertTrue(register.contains("heading()"))
        assertTrue(register.contains("liveRegion = LiveRegionMode.Assertive"))
        assertTrue(register.contains("stateDescription"))
        assertTrue(register.contains("S.AuthPasswordShown"))
    }

    @Test
    fun serverAddressDialogHasHeadingAndLiveStatus() {
        val dialog = read("screens/ServerAddressDialog.kt")
        assertTrue(dialog.contains("heading()"))
        assertTrue(dialog.contains("liveRegion = LiveRegionMode.Polite"))
        assertTrue(dialog.contains("liveRegion = LiveRegionMode.Assertive"))
    }

    @Test
    fun switchUsesAFortyEightDpTargetAndFocusColor() {
        val switch = read("components/Switch.kt")
        assertTrue(switch.contains("minWidth = 48.dp"))
        assertTrue(switch.contains("minHeight = 48.dp"))
        assertTrue(switch.contains("colors.focus"))
        assertTrue(switch.contains("sizeIn(minWidth = 48.dp, minHeight = 48.dp)"))
        val icon = read("components/IconButton.kt")
        assertTrue(icon.contains("minWidth = 48.dp"))
        assertTrue(icon.contains("colors.focus"))
        assertTrue(read("components/Button.kt").contains("colors.focus"))
        assertTrue(read("components/TextField.kt").contains("colors.focus"))
        assertTrue(read("components/SectionHeader.kt").contains("heading()"))
        assertTrue(read("components/Segmented.kt").contains("colors.focus"))
        assertTrue(read("components/ListRow.kt").contains("colors.focus"))
        assertTrue(read("screens/dashboard/DashboardScreen.kt").contains("colors.focus"))
    }

    @Test
    fun workflowActivityAndRunsNavigationAreNamed() {
        val workflows = read("screens/dashboard/WorkflowsPage.kt")
        assertTrue(workflows.contains("contentDescription"))
        assertTrue(workflows.contains("onOpenRuns"))
        assertTrue(workflows.contains("liveRegion = LiveRegionMode.Assertive"))
        val dashboard = read("screens/dashboard/DashboardScreen.kt")
        val workflowsCall = dashboard.substringAfter("WorkflowsPage(").substringBefore("DashboardTab.Runs ->")
        assertTrue(workflowsCall.contains("error = loadError"))
        assertFalse(workflows.contains("onClick = {}"))
        val nav = read("screens/dashboard/DashboardScreen.kt")
        assertTrue(nav.contains("this.selected = selected"))
        assertTrue(nav.contains("minHeight = 48.dp"))
        assertTrue(read("components/NavItem.kt").contains("minHeight = 48.dp"))
        assertTrue(read("components/TextLink.kt").contains("minHeight = 24.dp"))
    }

    @Test
    fun runsHeadingsAndReplayNoticeAreExposed() {
        val runs = read("screens/dashboard/RunsPage.kt")
        assertTrue(runs.contains("heading()"))
        assertTrue(runs.contains("liveRegion = LiveRegionMode.Polite"))
    }
}
