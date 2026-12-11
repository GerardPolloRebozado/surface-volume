# Mobile server address and Compose-built APK: evidence

Issue: #146 (`feat(mobile): support server address configuration and Android APK build`)

## Acceptance criteria

| Criterion | Where |
|---|---|
| Mobile UI configures the server base URL, persists it, and the API client uses it | [ServerAddress.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/ServerAddress.kt), [ServerAddressDialog.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/screens/ServerAddressDialog.kt), [App.kt](../../packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/App.kt) |
| Compose produces an installable APK, path stated in the README | [frontend-kmp/Dockerfile](../../packages/frontend-kmp/Dockerfile), [deploy/app/docker-compose.yml](../../deploy/app/docker-compose.yml), [README § Android app](../../README.md#android-app-apk) |
| Web serves the APK | [client.apk.ts](../../packages/web/src/pages/client.apk.ts), [/android page](../../packages/web/src/routes/Android.tsx) |

## Server address (Android emulator, API 37, debug APK)

| Step | Result |
|---|---|
| First launch | Sign-in screen shows `Server: http://10.0.2.2:8080 · Change` |
| Save `ftp://example.com` | Rejected inline: "Use an http:// or https:// address" |
| Enter `<LAN IP>:8080`, Test connection | "Server reachable", normalised to `http://<LAN IP>:8080` |
| Save, force-stop, relaunch | Still `http://<LAN IP>:8080`; `shared_prefs/surface_settings.xml` holds `server_base_url` |
| Sign in with an unknown account | "Invalid email or password": the API at the saved address answered |
| Use default, force-stop, relaunch | Back to `http://10.0.2.2:8080`; preference removed |

Unit tests: `./gradlew :shared:jvmTest` (`ServerAddressTest`, 9 tests).

## Compose APK build from a fresh clone

Run in a fresh `git clone` with the change applied and `cp .env.example .env`, under a
separate Compose project name so a running stack was not touched:

```bash
docker compose -p surface-fresh -f deploy/app/docker-compose.yml run --rm --build mobile
```

- First attempt failed with `cannot allocate memory`. Docker had 3.8 GiB, but the
  repository's `gradle.properties` asks for a 4 GiB Gradle heap plus a 3 GiB Kotlin
  daemon. The Dockerfile now caps the heap at 2.5 GiB, compiles Kotlin in-process
  and uses 2 workers.
- Second run: exit 0 in 4 min 25 s (Gradle cache warm from the first attempt).
- `dist/android/client.apk`: 16,747,473 bytes, contains `AndroidManifest.xml` and
  `classes.dex`. `aapt2 dump badging` reports `package: name='org.surfacevolume.surface'`
  `compileSdkVersion='37'`.
- `docker compose -f deploy/app/docker-compose.yml -f deploy/app/docker-compose.ghcr.yml config --services`
  lists `backend runner web`. `mobile` is behind the `apk` profile there.

## Web route

The built web server (`node dist/server/entry.mjs`) was run on a spare port:

| Request | Result |
|---|---|
| `GET /client.apk`, file missing | `404 text/plain` |
| `GET /client.apk`, file present | `200`, `application/vnd.android.package-archive`, `content-length: 16747473`, `attachment; filename="client.apk"`; the body is byte-identical to the file |
| `GET /android` without a session | `302 /signin` (the page is authenticated; the download is public) |

## Not verified

- The full `up -d --build` stack from the fresh clone was not started next to the
  developer's running `surface-app` stack, because the ports and the `backend` alias on
  `surface-net` would collide. The web container's read-only mount of `dist/android`
  takes effect when the `web` container is recreated.
- The Docker-built APK was not installed on a device; the identical Gradle debug
  build was.
