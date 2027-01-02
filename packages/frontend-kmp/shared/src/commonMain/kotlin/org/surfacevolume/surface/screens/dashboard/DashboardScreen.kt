package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.core.AppCatalogueEntry
import org.surfacevolume.core.ConnectionResource
import org.surfacevolume.core.WorkflowRun
import org.surfacevolume.surface.ApiWorkflowListItem
import org.surfacevolume.surface.ApiTemplate
import org.surfacevolume.surface.AuthSession
import org.surfacevolume.surface.ConnectionCallback
import org.surfacevolume.surface.LocalApiConfig
import org.surfacevolume.surface.DeadLetterEntry
import org.surfacevolume.surface.MobileApi
import org.surfacevolume.surface.openExternalUrl
import kotlinx.coroutines.launch
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.AppBar
import org.surfacevolume.surface.components.AppIcon
import org.surfacevolume.surface.components.AppShell
import org.surfacevolume.surface.components.Avatar
import org.surfacevolume.surface.components.Brand
import org.surfacevolume.surface.components.Eyebrow
import org.surfacevolume.surface.components.focusRing
import org.surfacevolume.surface.components.Icon
import org.surfacevolume.surface.components.IconButton
import org.surfacevolume.surface.components.NavItem
import org.surfacevolume.surface.components.TopRule
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.messageIn
import org.surfacevolume.surface.i18n.t
import org.surfacevolume.surface.i18n.tPlural
import org.surfacevolume.surface.i18n.translate

enum class DashboardTab(val label: S, val icon: AppIcon) {
    Workflows(S.NavWorkflows, AppIcon.Bolt),
    Runs(S.NavRuns, AppIcon.Activity),
    Reviews(S.NavReviews, AppIcon.Check),
    Services(S.NavServices, AppIcon.Layers),
    Templates(S.NavTemplates, AppIcon.Grid),
    Settings(S.NavSettings, AppIcon.Sliders),
}

@Composable
fun DashboardScreen(
    email: String,
    darkTheme: Boolean,
    onToggleTheme: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
    initialTab: DashboardTab = DashboardTab.Workflows,
    onLanguageChange: (Language) -> Unit = {},
) {
    val language = LocalLanguage.current
    val name = remember(email, language) {
        email.substringBefore('@').replaceFirstChar { it.uppercase() }
            .ifBlank { translate(language, S.DashboardFallbackName) }
    }
    var tab by remember { mutableStateOf(initialTab) }
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf(WorkflowFilter.All) }
    var building by remember { mutableStateOf<String?>(null) }
    val api = LocalApiConfig.current
    val scope = rememberCoroutineScope()
    var apps by remember { mutableStateOf<List<AppCatalogueEntry>>(emptyList()) }
    val connections = remember { mutableStateListOf<ConnectionResource>() }
    val workflowItems = remember { mutableStateListOf<ApiWorkflowListItem>() }
    val runItems = remember { mutableStateListOf<WorkflowRun>() }
    val templates = remember { mutableStateListOf<ApiTemplate>() }
    val deadLetters = remember { mutableStateListOf<DeadLetterEntry>() }
    val reviewItems = remember { mutableStateListOf<org.surfacevolume.surface.ApiReviewTask>() }
    var replayingId by remember { mutableStateOf<String?>(null) }
    var replayNotice by remember { mutableStateOf<String?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }

    fun refresh(notice: String? = null) {
        scope.launch {
            try {
                val loaded = MobileApi.apps(api)
                apps = loaded
                connections.clear()
                connections.addAll(MobileApi.connections(api))
                workflowItems.clear()
                workflowItems.addAll(MobileApi.workflows(api))
                runItems.clear()
                runItems.addAll(MobileApi.runs(api))
                templates.clear()
                templates.addAll(MobileApi.templates(api))
                deadLetters.clear()
                deadLetters.addAll(MobileApi.deadLetters(api))
                reviewItems.clear()
                reviewItems.addAll(MobileApi.reviews(api))
                loadError = notice
            } catch (error: Exception) {
                loadError = error.messageIn(language, S.CommonLoadFailed)
            }
        }
    }

    fun oauthNotice(callback: ConnectionCallback): String? {
        if (callback.status == "ok") return null
        val key = when (callback.reason) {
            "denied" -> S.ServicesOauthDenied
            "expired" -> S.ServicesOauthExpired
            else -> S.ServicesOauthFailed
        }
        return translate(language, key)
    }

    LaunchedEffect(Unit) {
        val pending = AuthSession.consumeConnectionCallback()
        if (pending != null) tab = DashboardTab.Services
        refresh(pending?.let(::oauthNotice))
    }

    DisposableEffect(language) {
        AuthSession.connectionCallbackListener = { callback ->
            tab = DashboardTab.Services
            refresh(oauthNotice(callback))
        }
        onDispose { AuthSession.connectionCallbackListener = null }
    }

    val workflows = workflowItems.toList().toRows(apps, language)
    val runs = runItems.toList().toRows(
        workflowItems.associate { it.workflow.id to it.workflow.name },
        workflowItems.associate { it.workflow.id to it.workflow.trigger.field("appId") },
        language,
    )
    val serviceConnections = connections.toList().toRows()

    fun toggle(id: String, enabled: Boolean) {
        scope.launch {
            try {
                if (enabled) MobileApi.enableWorkflow(api, id) else MobileApi.disableWorkflow(api, id)
                refresh()
            } catch (error: Exception) {
                loadError = error.messageIn(language, S.CommonLoadFailed)
            }
        }
    }

    if (building != null) {
        BuilderScreen(
            workflowId = building,
            apps = apps,
            connections = connections.toList(),
            onBack = { building = null; refresh() },
        )
        return
    }

    AppShell(
        modifier = modifier
            .fillMaxSize()
            .windowInsetsPadding(
                WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal),
            ),
        sidebar = {
            SidebarContent(
                name = name,
                email = email,
                tab = tab,
                onSelect = { tab = it },
                onSignOut = onSignOut,
            )
        },
        bar = {
            AppBar(
                title = t(tab.label),
                subtitle = subtitleFor(tab, workflows.size),
                actions = {
                    IconButton(
                        icon = if (darkTheme) AppIcon.Sun else AppIcon.Moon,
                        label = if (darkTheme) t(S.NavLightMode) else t(S.NavDarkMode),
                        onClick = onToggleTheme,
                    )
                    IconButton(
                        icon = AppIcon.Logout,
                        label = t(S.NavSignOut),
                        onClick = onSignOut,
                    )
                },
            )
        },
        compactNav = { CompactNav(tab = tab, onSelect = { tab = it }) },
        content = {
            when (tab) {
                DashboardTab.Workflows -> WorkflowsPage(
                    name = name,
                    workflows = workflows,
                    runs = runs,
                    query = query,
                    onQueryChange = { query = it },
                    filter = filter,
                    onFilterChange = { filter = it },
                    onToggle = ::toggle,
                    onRun = { workflow ->
                        scope.launch {
                            try {
                                MobileApi.runWorkflow(api, workflow.id)
                                refresh()
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                    onCreate = {
                        scope.launch {
                            try {
                                building = MobileApi.createWorkflow(api, translate(language, S.WorkflowsUntitled)).id
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                    onOpen = { workflow -> building = workflow.id },
                    onOpenRuns = { tab = DashboardTab.Runs },
                    onUseTemplate = {},
                    error = loadError,
                )
                DashboardTab.Runs -> RunsPage(
                    runs = runs,
                    deadLetters = deadLetters.toList(),
                    replayingId = replayingId,
                    replayNotice = replayNotice,
                    onReplay = { id ->
                        replayingId = id
                        scope.launch {
                            try {
                                val result = MobileApi.replayDeadLetter(api, id)
                                replayNotice = translate(language, S.RunsReplayQueued, result.runId.take(8))
                                refresh()
                            } catch (error: Exception) {
                                replayNotice = error.messageIn(language, S.RunsReplayFailed)
                            } finally {
                                replayingId = null
                            }
                        }
                    },
                )
                DashboardTab.Reviews -> ReviewsPage(
                    reviews = reviewItems.toList(),
                )
                DashboardTab.Services -> ServicesPage(
                    apps = apps,
                    connections = serviceConnections,
                    error = loadError,
                    onConnect = { appId, credentials ->
                        scope.launch {
                            try {
                                MobileApi.connect(api, appId, credentials)
                                refresh()
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                    onStartOAuth = { appId ->
                        scope.launch {
                            try {
                                openExternalUrl(MobileApi.startOAuth(api, appId))
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                    onDisconnect = { id ->
                        scope.launch {
                            try {
                                MobileApi.disconnect(api, id)
                                refresh()
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                    onTest = { id ->
                        scope.launch {
                            try {
                                val result = MobileApi.testConnection(api, id)
                                loadError = if (result.ok) null else result.message ?: translate(language, S.ServicesProviderRejected)
                                refresh()
                            } catch (error: Exception) {
                                loadError = error.messageIn(language, S.CommonLoadFailed)
                            }
                        }
                    },
                )
                DashboardTab.Templates -> TemplatesPage(
                    templates = templates,
                    onUse = { template ->
                        scope.launch {
                            try {
                                MobileApi.useTemplate(api, template.id)
                                refresh(translate(language, S.TemplateCreated))
                            } catch (error: Exception) {
                                loadError = error.messageIn(
                                    language,
                                    S.CommonLoadFailed,
                                )
                            }
                        }
                    },
                )
                DashboardTab.Settings -> SettingsPage(
                    name = name,
                    email = email,
                    darkTheme = darkTheme,
                    onToggleTheme = onToggleTheme,
                    onLanguageChange = onLanguageChange,
                    onSignOut = { AuthSession.clear(); onSignOut() },
                )
            }
        },
    )
}

@Composable
private fun ColumnScope.SidebarContent(
    name: String,
    email: String,
    tab: DashboardTab,
    onSelect: (DashboardTab) -> Unit,
    onSignOut: () -> Unit,
) {
    val colors = LocalAppColors.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Brand(fontSize = 19.sp)
        }

        Eyebrow(
            text = t(S.NavWork),
            modifier = Modifier.padding(start = 10.dp, top = 8.dp, bottom = 4.dp),
        )
        listOf(DashboardTab.Workflows, DashboardTab.Runs, DashboardTab.Services, DashboardTab.Templates)
            .forEach { item ->
                NavItem(
                    label = t(item.label),
                    icon = item.icon,
                    selected = tab == item,
                    onClick = { onSelect(item) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }

        Eyebrow(
            text = t(S.NavAccount),
            modifier = Modifier.padding(start = 10.dp, top = 16.dp, bottom = 4.dp),
        )
        NavItem(
            label = t(DashboardTab.Settings.label),
            icon = DashboardTab.Settings.icon,
            selected = tab == DashboardTab.Settings,
            onClick = { onSelect(DashboardTab.Settings) },
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(modifier = Modifier.weight(1f))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.fill, androidx.compose.foundation.shape.RoundedCornerShape(10.dp))
                .padding(8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Avatar(initials = name, size = 30.dp)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = name,
                    color = colors.ink,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = email,
                    color = colors.mute,
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            IconButton(icon = AppIcon.Logout, label = t(S.NavSignOut), onClick = onSignOut)
        }
    }
}

@Composable
private fun CompactNav(tab: DashboardTab, onSelect: (DashboardTab) -> Unit) {
    val colors = LocalAppColors.current
    Column(modifier = Modifier.fillMaxWidth().background(colors.card)) {
        TopRule()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            DashboardTab.entries.forEach { item ->
                CompactNavItem(
                    label = t(item.label),
                    icon = item.icon,
                    selected = tab == item,
                    onClick = { onSelect(item) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun CompactNavItem(
    label: String,
    icon: AppIcon,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAppColors.current
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    var focused by remember { mutableStateOf(false) }
    Column(
        modifier = modifier
            .onFocusChanged { focused = it.isFocused }
            .focusRing(focused, colors.focus, 8.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(
                when {
                    selected -> colors.fill
                    hovered -> colors.fill
                    else -> Color.Transparent
                },
            )
            .hoverable(interaction)
            .clickable(role = Role.Tab, onClick = onClick)
            .semantics { this.selected = selected }
            .defaultMinSize(minHeight = 48.dp)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(
            icon = icon,
            size = 15.dp,
            tint = if (selected) colors.ink else colors.mute,
        )
        Text(
            text = label,
            color = if (selected) colors.ink else colors.mute,
            fontSize = 10.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
private fun subtitleFor(tab: DashboardTab, workflowCount: Int): String = when (tab) {
    DashboardTab.Workflows -> tPlural(S.SubtitleWorkflowsOne, S.SubtitleWorkflowsOther, workflowCount)
    DashboardTab.Runs -> t(S.SubtitleRuns)
    DashboardTab.Reviews -> t(S.ReviewsTitle)
    DashboardTab.Services -> t(S.SubtitleServices)
    DashboardTab.Templates -> t(S.SubtitleTemplates)
    DashboardTab.Settings -> t(S.SubtitleSettings)
}
