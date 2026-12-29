# Android accessibility audit (WCAG 2.2 AA)

Issue: [#145](https://github.com/GerardPolloRebozado/surface-volume/issues/145).

The subject ([area-project.md](../area-project.md) line 127) makes the mobile builder out of scope: the mobile client lists workflows, enables and disables them, and shows what they did. [PLAN.md](../organization/PLAN.md) still asks this report to record that rule. A Compose builder exists ([BuilderScreen.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/BuilderScreen.kt)) and is reachable from the workflow list. It was not part of the subject screen set.

This audit uses **WCAG 2.2 AA**. Automated Android checks cover less of WCAG than the web axe run. TalkBack was not run.

## How to reproduce

```bash
bash scripts/audit-a11y.sh
```

The script uses `java` and the Android SDK from `PATH`. Optional overrides: `JAVA_HOME`, `ANDROID_HOME` or `ANDROID_SDK_ROOT`.

Android portion:

```bash
cd packages/frontend-kmp
./gradlew :androidApp:lintDebug :shared:jvmTest :core:jvmTest
```

`scripts/audit-a11y.sh` runs `:androidApp:lintDebug :shared:jvmTest` and copies lint XML/HTML into [`reports/`](reports/). `:core:jvmTest` was run separately during verification. Contrast for Compose tokens is in [`reports/contrast.json`](reports/contrast.json).

## Tools

| Tool | What it measured |
|---|---|
| `:androidApp:lintDebug` | Android lint, including any Accessibility-category issues the installed lint set reports |
| `tools/a11y/contrast.mjs` | `LightAppColors` / `DarkAppColors` hex pairs against 4.5:1 |
| `:shared:jvmTest` `AccessibilitySourceTest` | Source contracts for the semantics and size changes below |
| Manual source review of the PLAN screens | Headings, live regions, names, selected state, target size |

Lint is not an accessibility audit. The committed [`reports/android-lint.xml`](reports/android-lint.xml) has 30 warnings and **zero** issues in an Accessibility category. Categories present: Correctness, Performance, Usability:Icons, Productivity. Ids include `AndroidGradlePluginVersion`, `GradleDependency`, `NewerVersionAvailable`, `ObsoleteSdkInt`, `MonochromeLauncherIcon`, `UseKtx`.

No emulator `uiautomator` dump and no TalkBack session were recorded. The Android SDK command-line tools were installed; a device narration pass was not available in this environment.

## Screens

| PLAN screen | What was reviewed |
|---|---|
| Server address | [ServerAddressDialog.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/ServerAddressDialog.kt) |
| Register | [RegisterScreen.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/RegisterScreen.kt) |
| Login | [LoginScreen.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/LoginScreen.kt) |
| Workflow list | [WorkflowsPage.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/WorkflowsPage.kt), compact nav in [DashboardScreen.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/DashboardScreen.kt). Load/run/create failures render an assertive banner on this page. |
| Run result | [RunsPage.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/RunsPage.kt) — the runs list. There is no Android run-detail screen. |

## Baseline findings

[`reports/baseline/contrast.json`](reports/baseline/contrast.json): Compose light `faint` `#8B8992` failed 4.5:1 on the same surfaces as the web token (3.19 / 3.45 / 2.95). Dark faint-on-card was 4.49:1.

Source review before the fixes:

- Register title was not a heading. Register errors were not a live region. Password show/hide had no state description (login already exposed these).
- The server-address dialog had no heading. Connection-check status was not a live region.
- Focus rings used low-alpha `accentSoft`.
- `Switch` drew a 36×20 dp track with no 48 dp hit target. Several icon buttons and nav items were under 48 dp. WCAG 2.2 **2.5.8** Target Size (Minimum) is 24×24 CSS px unless spacing applies; this client also uses 48 dp as the product touch target.
- Workflow activity status was icon-only. “View runs” and “View all” were no-op clicks. Compact nav tabs lacked selected state.
- Runs list titles were not headings. The replay notice was not a live region.

## Fixes

| Finding | Change |
|---|---|
| 1.4.3 faint text | Light `faint` is `0xFF5F5D66`. Dark `faint` is `0xFF9A97A1`. Final contrast: 0 AA normal-text failures. |
| Register | Title `heading()`. Error `liveRegion = Assertive`. Password toggle `stateDescription` uses the existing shown/hidden strings. |
| Server address | Title `heading()`. Failed/error status assertive; running/reachable polite. |
| Focus | Focus rings use `colors.focus` on Button, IconButton, TextField, TextLink, Segmented, NavItem, ListRow, Switch, CompactNavItem. |
| Target size | Switch hit target `sizeIn` 48×48 dp; visual track stays 36×20. IconButton minimum 48 dp. NavItem and CompactNavItem `minHeight` 48 dp. TextLink minimum 24×24 dp. |
| Workflow list | Activity icons have a `contentDescription`. View runs / View all call `onOpenRuns`, which opens the Runs tab. Compact nav exposes `selected`. `loadError` is shown on the workflow list as an assertive banner. |
| Runs | Recent runs and dead-letter titles are headings. Replay notice is a polite live region. |

## Left unfixed, and why

- **Mobile builder.** Out of subject scope ([area-project.md](../area-project.md) line 127). The Compose builder is reachable from the workflow list and was not audited as a PLAN screen.
- **Run result is the runs list.** Android has no run-detail route. The audit treats the runs list as the run result and says so.
- **TalkBack.** Not run. Semantics tests read source, not a live accessibility tree.
- **Lint.** No Accessibility findings does not mean the UI meets WCAG. Lint did not flag the source issues listed above.
- **Hardcoded workflow stats.** `SuccessCard` still shows `"0"` and `"0%"` with an empty chart. That is invented UI data, which this repository forbids, and it is a pre-existing honesty bug. It is not a WCAG finding. This audit did not replace those figures with other invented numbers.
- **Compose web.** [ADR 0002](../adr/0002-kotlin-multiplatform-frontend.md) recorded unverified Compose web accessibility. The shipped web client is Astro and React; see [web.md](web.md).

## Tests

```bash
cd packages/frontend-kmp && ./gradlew :shared:jvmTest
```

`AccessibilitySourceTest` fails if the faint colors, register heading/live/password state, server-dialog heading/live regions, 48 dp switch target, named workflow activity, `onOpenRuns`, compact-nav selected state, 48 dp nav height, 24 dp text-link height, or runs headings/live notice are removed.
