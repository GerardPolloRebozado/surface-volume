# Web accessibility audit (WCAG 2.2 AA)

Issue: [#145](https://github.com/GerardPolloRebozado/surface-volume/issues/145). Closed [#71](https://github.com/GerardPolloRebozado/surface-volume/issues/71) asked for this directory.

The subject ([area-project.md](../area-project.md)) requires both clients to meet WCAG AA and a committed report of what was measured, with which tool, on which screens, what was fixed, and what was left unfixed and why. The PDF does not name 2.1 or 2.2. This audit uses **WCAG 2.2 AA**. WCAG 2.1 AA is a subset.

Automated tools cover only part of WCAG. Axe, Lighthouse, contrast math, and Playwright scripts are reproducible. They do not replace a screen-reader session.

## How to reproduce

API on `:8080` and web on `:4321` must already be up. Then:

```bash
bash scripts/audit-a11y.sh
```

That script uses `node`, `java`, and the Android SDK from `PATH`. Optional overrides: `NODE_BIN`, `JAVA_HOME`, `ANDROID_HOME` or `ANDROID_SDK_ROOT`. It unsets `PLAYWRIGHT_BROWSERS_PATH`, runs `tools/a11y/contrast.mjs` and `tools/a11y/web-audit.mjs`, then `:androidApp:lintDebug` and `:shared:jvmTest`. Committed raw output lives in [`reports/`](reports/) (`contrast.json`, `contrast.txt`, `web-axe.json`, `web-summary.json`, `web-audit.txt`, Android lint XML/HTML). The first run, before the fixes below, is kept in [`reports/baseline/`](reports/baseline/).

Web-only re-run:

```bash
cd tools/a11y && npm install && npx playwright install chromium
node contrast.mjs
node web-audit.mjs
```

The web audit signs in as `a11y.audit@example.com`, creates a workflow, saves an HTTP poll + request definition, starts a run, and opens `/runs/{runId}`. Access tokens last 15 minutes, so the script signs in again before every authenticated screen and fails if the browser lands on `/signin`.

## Tools

| Tool | What it measured |
|---|---|
| `@axe-core/playwright` with tags `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa` | Automated WCAG rules on the rendered page |
| Lighthouse accessibility category | Same family of automated checks, scored 0–1 |
| `tools/a11y/contrast.mjs` | Token pairs from `packages/web/src/styles/tokens.css` against 4.5:1. This is not a measurement of every rendered composite. |
| Playwright | First Tab stop, `main`, skip link, `h1`, unlabeled fields, 320×640 reflow (document overflow plus elements past the viewport or horizontally scrolling, excluding the React Flow canvas and `pre`/`code`), CSS `zoom: 2` document overflow |
| `packages/web/src/a11y.spec.ts` | Source contracts that fail if the listed fixes are reverted |

Axe `incomplete` counts are rules axe could not decide. They are not passes.

## Screens

PLAN screens, plus the public landing page and a 390×844 builder viewport:

| Id | Path | Final h1 |
|---|---|---|
| landing | `/` | Chaos in.Clarity out. (`textContent` drops the line break) |
| register | `/register` | Create your account |
| login | `/signin` | Welcome back |
| home | `/workflows` | Workflows |
| builder | `/builder/{id}` | Builder |
| builder-narrow | same builder at 390×844 | Builder |
| runs | `/runs` | Runs |
| run-result | `/runs/{runId}` | Run detail |

Final run: [`reports/web-axe.json`](reports/web-axe.json) generated `2026-12-31T09:57:41.680Z`. Every screen above had **0 axe violations**, a `main` landmark, a skip link, no unlabeled fields, Lighthouse accessibility **1** and no failed Lighthouse audits where Lighthouse ran (`builder-narrow` skipped Lighthouse). First Tab on every screen focused **Skip to main content**. 320 px reflow `overflowX` was **false** on every screen, including an empty clipped-element list. A separate 320 px Playwright check scrolled the outline and hit-tested Connect to, Connect, and Disconnect: each control was inside the outline and received the pointer event. CSS 200% zoom document overflow was **false** on every screen. Landing is now fully clean (0 incomplete); both builder viewports still report one axe `incomplete` rule, `color-contrast`, for trigger-card text axe considers overlapped by canvas elements — measured token ratios for that text on its card background pass AA in both themes (see Left unfixed).

## Baseline findings (before fixes)

From [`reports/baseline/web-summary.json`](reports/baseline/web-summary.json) and [`reports/baseline/web-axe.json`](reports/baseline/web-axe.json):

| Screen | Axe | Other |
|---|---|---|
| landing | `color-contrast` | no skip link; 320 px `scrollWidth` 409 vs `clientWidth` 320 |
| register | `color-contrast`, `link-in-text-block` | no `h1`, no `main`, no skip; Lighthouse 0.87 |
| login | `link-in-text-block` | no `h1`, no `main`, no skip; Lighthouse 0.93 |
| home | `color-contrast` | |
| builder | `color-contrast` | Lighthouse 0.94 |
| builder-narrow | `button-name` | test-run control had no accessible name when the label was hidden |
| runs | `color-contrast` | Lighthouse 0.92 |
| run-result | `color-contrast` | audit fell back to `/runs` because an empty workflow cannot start |

[`reports/baseline/contrast.json`](reports/baseline/contrast.json): light `--faint` `#8b8992` was 3.19:1 on `--win`, 3.45:1 on `--card`, 2.95:1 on `--side`. Dark faint-on-card was 4.49:1.

Manual review also found, and the source tests now lock:

- Register errors were not `role="alert"`; password fields were not `aria-invalid`.
- Workflow row buttons did not include the workflow name. Accessible names must still contain the visible label (WCAG 2.5.3).
- Collapsed sidebar links relied on `title`.
- Run filters lacked `aria-pressed`. Run and step errors were not alerts. Step titles were not headings.
- The builder outline was hidden below `lg`. Connecting steps was drag-only (WCAG 2.2 **2.5.7**). Canvas nodes were not keyboard-focusable. The issues panel was not a modal. Configure fields lacked wired labels. The Configure tab navigated to `/services`.
- Accent pills and the sidebar initials chip (`--accent` on `--accent-soft`) measured about 4.3:1.

## Fixes

| Finding | Change |
|---|---|
| 1.4.3 faint text | Light `--faint` is `#5f5d66` (5.99 / 6.47 / 5.54 on win / card / side). Dark `--faint` is `#9a97a1` (faint-on-card 5.30). [`reports/contrast.json`](reports/contrast.json): 48 pairs, 0 AA normal-text failures. |
| Accent on accent-soft | `Pill` accent tone, `.pill-accent`, `.ref`, and the sidebar/settings initials chips use `text-ink` on `bg-accent-soft`. |
| Public landmarks | `publicShell` adds the skip link. Header and footer stay outside `<main id="main">` on the landing page; register and login wrap their form in that main. The compact app nav sits outside `main` and is named Sections. Field focus uses the 3 px `--focus` outline instead of `outline: none`. |
| Register / login | `h1`, underlined in-text links, `role="alert"`, `aria-invalid` / `aria-describedby` on the password field. |
| 1.4.10 reflow | Landing header/hero/steps wrap at 320 px. Compact app nav, `ListRow`, and `Topbar` wrap. Below `lg`, builder outline, canvas, and configure stack in a column. The outline scrolls so Connect and Disconnect stay reachable. |
| Home actions | Row buttons use the visible label plus the workflow name. Errors are `role="alert"`. Sidebar links and sign-out have `aria-label`. |
| Runs | Filters use `aria-pressed`. Replay errors are alerts. Run detail steps are `h2` / `h3`; failures are alerts. |
| Builder | Outline stays available below `lg` and is the complete keyboard view ([ADR 0021](../adr/0021-canvas-builder.md)). Connect / disconnect selects call the same `onConnect` path as a drag. Nodes and edges are focusable. Issues dialog is `role="dialog"` `aria-modal="true"` with a focus trap. Field editors use `<label htmlFor>`. Catalogue `choices` are read as either a record or an array, matching `GET /apps`. Configure stays on the builder. Test-run always has an `aria-label`. The reset-zoom control’s accessible name includes the visible `100%`. |

## Left unfixed, and why

- **Canvas pointer limits.** [ADR 0021](../adr/0021-canvas-builder.md) keeps the canvas pointer-oriented and names the outline as the accessible complete view. Pan, zoom, the minimap, and dragging a node stay canvas-first. Keyboard users connect and disconnect from the outline. #145 covers both views; the residual canvas limit is recorded here.
- **Outline shape.** The outline is still a flat step list. A branch path is a select, not path slots in the list. That is enough to edit the graph without the canvas; it is not the wireframe’s nested path view.
- **Axe `incomplete` (builder only).** Both builder viewports report one incomplete `color-contrast` rule in the 2026-12-31 run: axe cannot determine the background of trigger-card text it considers overlapped by canvas elements (`elementsFromPoint` at the text centre returns the text element itself, so this is a determination failure, not a measured failure). Measured token ratios for that text on the card background pass AA normal text in both themes (`contrast.json`: light mute-on-card 6.47:1, faint-on-card 6.47:1; dark mute-on-card 7.37:1, faint-on-card 5.30:1; ink-on-card higher in both). Landing incompletes were fixed by making the hero card background solid and replacing the decorative ✓ glyph with an SVG icon, and the React Flow attribution link now sits on a solid card background in ink.
- **Token contrast only.** `contrast.mjs` checks named token pairs. Rendered composites that are not those pairs still need the axe/Lighthouse pass.
- **200% zoom method.** The script sets `document.documentElement.style.zoom = '2'` and checks document horizontal overflow. CSS zoom scales `getBoundingClientRect`, so the zoom step does not reuse the 320 px clipped-element scan. That is not a full 1.4.4 text-resize session in every browser.
- **Keyboard script.** It records the first Tab stop only. It does not walk every control.
- **Screen readers.** VoiceOver and NVDA were not run.
- **French.** The audit ran with `html[lang=en]`. French uses the same components.
- **Compose web.** [ADR 0002](../adr/0002-kotlin-multiplatform-frontend.md) discussed Compose web accessibility. The shipped web client is Astro and React, so this report covers that client.

## Tests

```bash
pnpm --filter surface-web test
```

`src/a11y.spec.ts` fails if the faint tokens, public skip/`main`, register/login headings and alerts, workflow names, run `aria-pressed`, run-detail headings, accent-soft `text-ink`, wrap/stack layout, catalogue `fieldChoices`, or builder outline/connect/modal/reset-zoom contracts are removed.
