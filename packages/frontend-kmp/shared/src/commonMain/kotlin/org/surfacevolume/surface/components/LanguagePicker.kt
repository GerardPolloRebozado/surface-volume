package org.surfacevolume.surface.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.surfacevolume.surface.LocalAppColors
import org.surfacevolume.surface.i18n.Language
import org.surfacevolume.surface.i18n.LocalLanguage
import org.surfacevolume.surface.i18n.S
import org.surfacevolume.surface.i18n.t

@Composable
fun LanguagePicker(
    onChange: (Language) -> Unit,
    modifier: Modifier = Modifier,
    showLabel: Boolean = true,
) {
    val colors = LocalAppColors.current
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (showLabel) Text(text = t(S.LanguageLabel), color = colors.mute, fontSize = 11.sp)
        Segmented(
            options = Language.entries.map { it to it.nativeName },
            selected = LocalLanguage.current,
            onSelect = onChange,
        )
    }
}
