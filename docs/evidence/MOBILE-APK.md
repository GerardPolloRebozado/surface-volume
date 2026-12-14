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

## Local network permission (Android 17, SDK 37)

From the rebuilt stack, `Test connection` to the default `http://10.0.2.2:8080` timed
out, while Chrome on the same emulator loaded `/health`.

| App state | `Test connection` to `http://10.0.2.2:8080` |
|---|---|
| `ACCESS_LOCAL_NETWORK` not declared | Connect timeout |
| Declared and granted (`pm grant`) | Server reachable |
| Revoked (`pm revoke`) | Connect timeout |
| Fix: declared and requested in `MainActivity` at startup; user taps Allow | Server reachable |
| Relaunch after granting | No second prompt |

A LAN address such as `192.168.1.248` worked without the permission only because it
is not on the emulator's own subnet. On a phone, the computer's LAN address is on the
same subnet, so it needs the permission too.

## Full stack (rebuilt in place)

`docker compose -f deploy/app/docker-compose.yml up -d --build`: exit 0 in 2 min 54 s.
`mobile` exited 0. backend, web and runner were up with 0 restarts.
`GET /health` returned 200. `GET http://localhost:4321/client.apk` returned 200 and was byte-identical to
`dist/android/client.apk`. `GET /android` without a session returned 302 to `/signin`.

## Not verified

- The full stack was rebuilt in place, not started from the fresh clone, because
  the developer's stack was using the same ports and network alias.
- Settings → Server address while signed in (needs an account).
- Emulator runs showed "isn't responding" dialogs while the load was high (8 GB host
  with Docker at 4 GB). The app's traces could not be read on a non-root image.
