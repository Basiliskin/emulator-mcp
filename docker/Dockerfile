# UNTESTED: written from review only. Not built, not run, no Linux x86 KVM host was available.
# Base image, packages and emulator flags follow public examples used as leads only:
# budtmo/docker-android and android-emulator-container-scripts. This is not a tested recipe.
# Needs a Linux x86_64 host with hardware virtualization (/dev/kvm).
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive \
    ANDROID_SDK_ROOT=/opt/android-sdk \
    ANDROID_AVD_HOME=/overlay/avd \
    PATH=/opt/android-sdk/emulator:/opt/android-sdk/platform-tools:/opt/android-sdk/cmdline-tools/latest/bin:$PATH

# UNTESTED package list.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip openjdk-17-jre-headless qemu-utils qemu-kvm \
      libpulse0 libnss3 libx11-6 libxcursor1 socat \
    && rm -rf /var/lib/apt/lists/*

# UNTESTED: SDK install. Use the command-line tools URL from developer.android.com and pin a version.
# The Baseline's system image must be x86_64; an arm64-v8a Baseline will not run here.
# RUN sdkmanager "emulator" "platform-tools"

COPY <<'ENTRY' /usr/local/bin/start-device
#!/bin/sh
# UNTESTED. /baseline (read-only) holds Dataset_Play.avd and Dataset_Play.ini; /overlay is this container's own volume.
set -eu
AVD=Dataset_Play
SRC=/baseline/$AVD.avd
DST=$ANDROID_AVD_HOME/$AVD.avd
if [ ! -d "$DST" ]; then
  mkdir -p "$DST"
  for f in "$SRC"/*; do
    case "$f" in
      *.img) qemu-img create -f qcow2 -F raw -b "$f" "$DST/$(basename "$f")" ;;
      *) cp -r "$f" "$DST/" ;;
    esac
  done
  sed "s#^path=.*#path=$DST#" "/baseline/$AVD.ini" > "$ANDROID_AVD_HOME/$AVD.ini"
fi
# adb in the container listens on loopback; socat re-exposes it on the container's interface.
adb start-server
socat TCP-LISTEN:5555,fork,reuseaddr TCP:127.0.0.1:5555 &
exec emulator -avd "$AVD" -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -accel on -port 5554
ENTRY
RUN chmod +x /usr/local/bin/start-device

EXPOSE 5555
ENTRYPOINT ["/usr/local/bin/start-device"]
