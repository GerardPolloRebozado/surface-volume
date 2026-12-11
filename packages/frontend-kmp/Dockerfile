# syntax=docker/dockerfile:1.7
# Builds the Android debug APK. The runtime stage copies it to /apk/client.apk and exits.
FROM eclipse-temurin:17-jdk AS builder

ARG ANDROID_CMDLINE_TOOLS_VERSION=11076708
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV PATH="${ANDROID_HOME}/cmdline-tools/latest/bin:${PATH}"

RUN apt-get update \
 && apt-get install -y --no-install-recommends unzip curl \
 && rm -rf /var/lib/apt/lists/*

RUN mkdir -p "${ANDROID_HOME}/cmdline-tools" \
 && curl -fsSL -o /tmp/cmdline-tools.zip \
    "https://dl.google.com/android/repository/commandlinetools-linux-${ANDROID_CMDLINE_TOOLS_VERSION}_latest.zip" \
 && unzip -q /tmp/cmdline-tools.zip -d /tmp/cmdline-tools \
 && mv /tmp/cmdline-tools/cmdline-tools "${ANDROID_HOME}/cmdline-tools/latest" \
 && rm -rf /tmp/cmdline-tools /tmp/cmdline-tools.zip \
 && yes | sdkmanager --licenses > /dev/null \
 && sdkmanager "platform-tools"

WORKDIR /src
COPY packages/contract ./packages/contract
COPY packages/frontend-kmp ./packages/frontend-kmp

ARG SURFACE_VOLUME_API_BASE_URL=http://10.0.2.2:8080
ENV SURFACE_VOLUME_API_BASE_URL=${SURFACE_VOLUME_API_BASE_URL}

ARG GRADLE_JVMARGS="-Xmx2560m -XX:MaxMetaspaceSize=768m -Dfile.encoding=UTF-8"
ARG GRADLE_MAX_WORKERS=2

WORKDIR /src/packages/frontend-kmp
RUN --mount=type=cache,target=/root/.gradle \
    ./gradlew :androidApp:assembleDebug --no-daemon --console=plain \
      "-Dorg.gradle.jvmargs=${GRADLE_JVMARGS}" \
      -Pkotlin.compiler.execution.strategy=in-process \
      --max-workers="${GRADLE_MAX_WORKERS}" \
 && cp androidApp/build/outputs/apk/debug/androidApp-debug.apk /opt/client.apk

FROM busybox:1.37
COPY --from=builder /opt/client.apk /opt/client.apk
CMD ["sh", "-c", "mkdir -p /apk && cp /opt/client.apk /apk/client.apk && ls -l /apk/client.apk"]
