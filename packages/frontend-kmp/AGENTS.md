# frontend-kmp

Kotlin Multiplatform UI for Android, desktop, iOS and web. It shares one Compose UI
and one HTTP layer; the API is the only source of data.

## Modules

| Module | Role |
|---|---|
| `core` | Serializable models, formatting, demo fixtures for contract tests |
| `shared` | Compose UI, Ktor client, screens, components, theme |
| `androidApp` | Android entry, base URL BuildConfig |
| `desktopApp` | JVM desktop entry |
| `webApp` | Wasm/JS web entry |
| `iosApp` | Xcode project |

`shared` targets `jvm`, `js`, `wasmJs`, `android`, `iosArm64`,
`iosSimulatorArm64`; Ktor engines differ per target (OkHttp, JS, Darwin). A new
dependency must support all of them or go in the target source set.

## Data flow

```
screens/DashboardScreen.kt
  └─ MobileApi (Ktor, bearer token from AuthSession)
       └─ NestJS
core/Models.kt + contract fixtures
  └─ ContractTest (strict decode)
```

- `MobileApi.kt` is the only place that builds URLs or calls `HttpClient`.
- API responses use `ignoreUnknownKeys = true`, so a new server field does not
  crash an older app.
- `core/DemoData.kt` decodes the shared fixtures with
  `ignoreUnknownKeys = false`. That is the strict gate: a fixture shape the models
  do not know fails `:core:jvmTest`.

## Screens

`shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/dashboard/`:

| Screen | Shows |
|---|---|
| `DashboardScreen.kt` | Shell, nav, refresh, action dispatch |
| `WorkflowsPage.kt` | Workflow list, filters, enable/disable/run |
| `BuilderScreen.kt` | Graph composer, catalogue-driven actions |
| `RunsPage.kt` | Run history |
| `ServicesPage.kt` | Connections rendered from `app.auth.fields` |
| `TemplatesPage.kt` | Templates |
| `SettingsPage.kt` | Account and theme |

Screens receive data and callbacks. They do not fetch. Loading and errors are
handled in the dashboard shell so tabs share one state.

## Adding a screen or a call

1. Add the endpoint call in `MobileApi.kt`, with a request DTO only if the body is
   not a simple map.
2. Add the response model in `core/Models.kt` if it is shared, or an `Api*` DTO in
   `MobileApi.kt` if it is transport-only.
3. Add the screen under `screens/dashboard/` and wire it into `DashboardScreen`.
4. Update the fixture in `packages/contract/fixtures/` and `ContractTest` if the
   shape is part of the contract.
5. Run `./gradlew :core:jvmTest` and `:androidApp:assembleDebug`.

## Languages

English and French, in `shared/.../surface/i18n/`. Keys are the `S` enum, with
`EnStrings` / `FrStrings` maps. `App.kt` provides `LocalLanguage` from the stored
choice or the system locale. Composables call `t(S.Key)`; API code throws
`LocalizedException(S.Key)`. `StringsTest` fails when a language misses a key.
Full guide: [`docs/i18n.md`](../../docs/i18n.md).

## Catalogue-driven UI

`ServicesPage` renders `app.auth.fields`. `BuilderScreen` reads `app.actions` and
`app.triggers` for selection, but its node inputs are currently one hardcoded status
field and it does not render `app.actionFields`/`app.triggerFields`. Do not hardcode
a service list or an action list. `Service.from(appId)` is a display fallback
(name, color, icon), not a catalogue.

## Base URL

The server address the user saves in the app wins. It is set from the sign-in or
register screen ("Server: … · Change") or Settings → Server address, and is persisted
per device by `ServerAddressStore` over `platformSettingsStorage()`
(SharedPreferences, `java.util.prefs`, NSUserDefaults, `localStorage`). Saving a
different address signs the user out. "Use default" clears it.

The build/launch value passed to `App(ApiConfig(...))` is only the default. On Android
it resolves in this order:

1. `-Psurface.api.baseUrl=...`
2. `SURFACE_VOLUME_API_BASE_URL`
3. `local.properties`
4. `http://10.0.2.2:8080`

The emulator reaches the host at `10.0.2.2`; a physical device needs the machine's
LAN IP. Since `targetSdk` 37, reaching the device's own network needs the runtime
permission `ACCESS_LOCAL_NETWORK`; `MainActivity` requests it at startup. Without it,
connections to `10.0.2.2` or a LAN address time out. Desktop and web pass their default from the entry point.

## Commands

```bash
cd packages/frontend-kmp
./gradlew :core:jvmTest
./gradlew :shared:jvmTest
./gradlew :androidApp:assembleDebug
./gradlew :desktopApp:run
```

`local.properties` is machine-specific and must not be committed.

## Do not

- Call the API from a composable.
- Add business rules that belong in the backend or `:core`.
- Loosen `ignoreUnknownKeys` in `DemoData` to make a fixture test pass.
- Add a hardcoded service, workflow or run to make a screen look full.
- Assume web and Android share a base URL.
