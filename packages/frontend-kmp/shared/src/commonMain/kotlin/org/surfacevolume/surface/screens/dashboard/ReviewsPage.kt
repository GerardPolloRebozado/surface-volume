package org.surfacevolume.surface.screens.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.surfacevolume.surface.ApiReviewTask
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.components.Card
import org.surfacevolume.surface.components.Page
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t

private fun proposedText(proposed: JsonElement): String {
  val value = (proposed as? JsonObject)?.get("value") ?: proposed
  return value.toString().trim('"')
}

@Composable
internal fun ReviewsPage(reviews: List<ApiReviewTask>) {
  Page {
    Text(
      text = t(S.ReviewsTitle),
      color = LocalAppColors.current.ink,
      fontSize = 17.sp,
      fontWeight = FontWeight.SemiBold,
      modifier = Modifier.semantics { heading() },
    )
    if (reviews.isEmpty()) {
      Text(
        text = t(S.ReviewsEmpty),
        color = LocalAppColors.current.mute,
        fontSize = 13.sp,
      )
    } else {
      Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        reviews.forEach { review ->
          Card(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text(
                text = "${t(S.ReviewsWorkflow)}: ${review.workflowId.take(8)}",
                color = LocalAppColors.current.ink,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
              )
              Text(
                text = review.nodeId,
                color = LocalAppColors.current.mute,
                fontSize = 12.sp,
              )
              Text(
                text = "${t(S.ReviewsProposed)}: ${proposedText(review.proposedOutput)}",
                color = LocalAppColors.current.ink,
                fontSize = 13.sp,
              )
              Text(
                text = "${t(S.ReviewsExpires)}: ${review.expiresAt}",
                color = LocalAppColors.current.mute,
                fontSize = 12.sp,
              )
            }
          }
        }
      }
    }
  }
}
