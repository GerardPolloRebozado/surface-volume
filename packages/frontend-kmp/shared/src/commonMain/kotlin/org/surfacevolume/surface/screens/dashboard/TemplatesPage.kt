package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.ApiTemplate
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.Button
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.Page
import org.surfacevolume.surface.components.ServiceIcon
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t

@Composable
internal fun TemplatesPage(
    templates: List<ApiTemplate>,
    onUse: (ApiTemplate) -> Unit,
) {
    val colors = LocalAppColors.current
    Page(contentMaxWidth = 900.dp) {
        Text(
            text = t(S.TemplatesTitle),
            color = colors.ink,
            fontSize = 20.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = t(S.TemplatesLead),
            color = colors.mute,
            fontSize = 13.sp,
            lineHeight = 19.sp,
        )
        if (templates.isEmpty()) {
            Text(
                text = t(S.TemplatesEmpty),
                color = colors.mute,
                fontSize = 12.sp,
            )
        }
        templates.forEach { template ->
            Card(contentPadding = 16.dp, contentSpacing = 10.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        template.requiredApps.forEach { appId ->
                            val service = Service.from(appId)
                            ServiceIcon(icon = service.icon, tint = service.tint, size = 24.dp)
                        }
                    }
                    Text(
                        text = template.title,
                        color = colors.ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    Button(text = t(S.TemplatesUse), onClick = { onUse(template) }, small = true)
                }
                Text(
                    text = listOfNotNull(
                        template.authorName,
                        template.visibility,
                        "${template.useCount}",
                    ).joinToString(" · "),
                    color = colors.faint,
                    fontSize = 11.sp,
                )
                Text(
                    text = template.description,
                    color = colors.mute,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                )
                Text(
                    text = template.requiredApps.joinToString(" · "),
                    color = colors.faint,
                    fontSize = 11.sp,
                )
            }
        }
    }
}
