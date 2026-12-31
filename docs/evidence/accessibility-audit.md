# Accessibility audit evidence (#145)

Both clients were audited against **WCAG 2.2 AA**. The subject asks for a committed report of tools, screens, findings, fixes, and leftovers. The full reports are:

- [Web](../accessibility/web.md) — register, login, home, builder, run result (plus landing)
- [Android](../accessibility/android.md) — server address, register, login, workflow list, run result

Raw tool output: [`docs/accessibility/reports/`](../accessibility/reports/). Pre-fix snapshot: [`docs/accessibility/reports/baseline/`](../accessibility/reports/baseline/).

Reproduce with `bash scripts/audit-a11y.sh` while the API (`:8080`) and web (`:4321`) are up.

## Result of the final automated run

| Check | Result |
|---|---|
| Token contrast, 48 pairs | 0 AA normal-text failures ([contrast.json](../accessibility/reports/contrast.json)). Token pairs only. |
| axe WCAG 2.2 AA on the web screens | 0 violations ([web-summary.json](../accessibility/reports/web-summary.json)). Landing is fully clean after the 2026-12-31 fixes (solid hero card, SVG check icon, solid attribution background in ink); both builder viewports still report one incomplete `color-contrast` from axe's overlap determination, with measured token ratios passing AA (see [web.md](../accessibility/web.md)). |
| Lighthouse accessibility | 1, with no failed audits, on every web screen where it ran |
| 320 px reflow | document `scrollWidth` equals `clientWidth`, and the clipped-element scan is empty, on the audited web screens. That scan does not detect one control covering another. Below `lg` the builder stacks outline, canvas, and configure, and the outline scrolls so Connect and Disconnect can be brought into view. |
| CSS 200% zoom | no document horizontal overflow on the audited web screens |
| Android lint | 30 warnings, none in an Accessibility category ([android-lint.xml](../accessibility/reports/android-lint.xml)) |

Automated tools do not prove full WCAG conformance. Residuals, including the pointer-oriented canvas, the Android runs list standing in for run detail, the out-of-scope mobile builder, and TalkBack not being run, are listed in the two reports.
