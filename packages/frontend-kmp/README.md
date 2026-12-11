This is a Kotlin Multiplatform project targeting Android, iOS, Web, Desktop (JVM).

* [/core](./core/src) is the business logic shared by every UI, Compose or not:
  DTOs mirroring the API contract (`Models.kt`), helpers over the workflow graph
  (`WorkflowGraph.kt`) and the contract's fixtures decoded for the demo
  (`DemoData.kt`). It has no Compose dependency. The JSON it decodes is
  `packages/contract/fixtures`, the same files the React app imports, and
  `:core:jvmTest` decodes them with `ignoreUnknownKeys = false` so a change on
  one side fails the build on the other.

* [/iosApp](./iosApp/iosApp) contains an iOS application. Even if you’re sharing your UI with Compose Multiplatform,
  you need this entry point for your iOS app. This is also where you should add SwiftUI code for your project.

* [/shared](./shared/src) is for code that will be shared across your Compose Multiplatform applications.
  It contains several subfolders:
  - [commonMain](./shared/src/commonMain/kotlin) is for code that’s common for all targets.
  - Other folders are for Kotlin code that will be compiled for only the platform indicated in the folder name.
    For example, if you want to use Apple’s CoreCrypto for the iOS part of your Kotlin app,
    the [iosMain](./shared/src/iosMain/kotlin) folder would be the right place for such calls.
    Similarly, if you want to edit the Desktop (JVM) specific part, the [jvmMain](./shared/src/jvmMain/kotlin)
    folder is the appropriate location.

### Server address

The app talks to the API at a server address the user can change at runtime: on the
sign-in screen tap **Change** next to "Server: …", or open **Settings → Server address**.
The value is validated, can be checked with **Test connection** (`GET /health`), and is
saved on the device, so it survives restarts. **Use default** goes back to the
build-time value (`SURFACE_VOLUME_API_BASE_URL`, default `http://10.0.2.2:8080` on Android).

- Android emulator: `http://10.0.2.2:8080`
- Physical device on the same network: `http://<your computer's LAN IP>:8080`

### Running the apps

Use the run configurations provided by the run widget in your IDE's toolbar. You can also use these commands and options:

- Android app: `./gradlew :androidApp:assembleDebug`
- Desktop app:
  - Hot reload: `./gradlew :desktopApp:hotRun --auto`
  - Standard run: `./gradlew :desktopApp:run`
- Web app:
  - Wasm target (faster, modern browsers): `./gradlew :webApp:wasmJsBrowserDevelopmentRun`
  - JS target (slower, supports older browsers): `./gradlew :webApp:jsBrowserDevelopmentRun`
- iOS app: open the [/iosApp](./iosApp) directory in Xcode and run it from there.

### Running tests

Use the run button in your IDE's editor gutter, or run tests using Gradle tasks:

- Android tests: `./gradlew :shared:testAndroidHostTest`
- Desktop tests: `./gradlew :shared:jvmTest`
- Web tests:
  - Wasm target: `./gradlew :shared:wasmJsTest`
  - JS target: `./gradlew :shared:jsTest`
- iOS tests: `./gradlew :shared:iosSimulatorArm64Test`

---

Learn more about [Kotlin Multiplatform](https://www.jetbrains.com/help/kotlin-multiplatform-dev/get-started.html),
[Compose Multiplatform](https://kotlinlang.org/compose-multiplatform/),
[Kotlin/Wasm](https://kotl.in/wasm/)…

We would appreciate your feedback on Compose/Web and Kotlin/Wasm in the public Slack channel [#compose-web](https://slack-chats.kotlinlang.org/c/compose-web).
If you face any issues, please report them on [YouTrack](https://youtrack.jetbrains.com/newIssue?project=CMP).