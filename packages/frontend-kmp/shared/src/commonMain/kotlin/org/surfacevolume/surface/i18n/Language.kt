package org.surfacevolume.surface.i18n

enum class Language(val code: String, val nativeName: String) {
    EN("en", "English"),
    FR("fr", "Français"),
    ;

    fun isSingular(count: Long): Boolean = when (this) {
        EN -> count == 1L
        FR -> count == 0L || count == 1L
    }

    val decimalSeparator: Char
        get() = when (this) {
            EN -> '.'
            FR -> ','
        }

    companion object {
        val Default: Language = EN

        fun fromCode(code: String?): Language? {
            val primary = code?.trim()?.lowercase()?.substringBefore('-')?.substringBefore('_')
            if (primary.isNullOrEmpty()) return null
            return entries.firstOrNull { it.code == primary }
        }

        fun resolve(stored: String?, system: String?): Language =
            fromCode(stored) ?: fromCode(system) ?: Default
    }
}
