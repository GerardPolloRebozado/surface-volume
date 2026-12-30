package org.surfacevolume.surface.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.LocalAppColors

@Composable
fun TextLink(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = LocalAppColors.current.accent,
    hoverColor: Color = color,
    fontSize: TextUnit = 11.sp,
    fontWeight: FontWeight = FontWeight.Medium,
    underlineOnHover: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    var focused by remember { mutableStateOf(false) }
    Text(
        text = text,
        color = if (hovered) hoverColor else color,
        fontSize = fontSize,
        fontWeight = fontWeight,
        textDecoration = if (hovered && underlineOnHover) TextDecoration.Underline else null,
        modifier = modifier
            .onFocusChanged { focused = it.isFocused }
            .focusRing(focused, LocalAppColors.current.focus, 6.dp)
            .clip(RoundedCornerShape(6.dp))
            .hoverable(interaction)
            .clickable(role = Role.Button, onClick = onClick)
            .defaultMinSize(minWidth = 24.dp, minHeight = 24.dp)
            .padding(horizontal = 2.dp, vertical = 4.dp),
    )
}
