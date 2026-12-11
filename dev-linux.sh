#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Codyxander

# Linux counterpart of dev-windows.ps1 + dev-android.ps1.
# Windows-only steps are dropped: no Defender exclusion, and clearing the Rust
# incremental cache needs no takeown/icacls/elevation (target/ is owned by you).
set -u

PROJECT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="$PROJECT_ROOT/src-tauri/target"
cd "$PROJECT_ROOT" || exit 1

# Force adb's internal mDNS implementation (OpenScreen), as in dev-android.ps1:
# avoids 'protocol fault (couldn't read status message)' on Android 11+ pairing.
export ADB_MDNS_OPENSCREEN=1

ADB=''
IP_PORT_RE='^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:[0-9]+$'

color() {
  local code=''
  case "$2" in
    Red) code='31' ;;
    Green) code='32' ;;
    Yellow) code='33' ;;
    Cyan | DarkCyan) code='36' ;;
    DarkGray) code='90' ;;
  esac
  if [[ -n "$code" ]]; then
    printf '\e[%sm%s\e[0m\n' "$code" "$1"
  else
    printf '%s\n' "$1"
  fi
}

title() {
  clear
  color '====================================' DarkCyan
  color " $1" Cyan
  color '====================================' DarkCyan
}

wait_input() {
  echo
  read -r -p 'Press Enter to continue' _
}

# ================= DESKTOP =================

install_dependencies() {
  color 'Installing dependencies...' Yellow
  pnpm run setup
}

clear_port() {
  color 'Clearing port 5173...' Yellow
  local pids
  if command -v lsof >/dev/null 2>&1; then
    pids="$(lsof -t -iTCP:5173 -sTCP:LISTEN 2>/dev/null | sort -u)"
  else
    pids="$(ss -ltnpH 'sport = :5173' 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u)"
  fi

  if [[ -z "$pids" ]]; then
    color 'Port already free' Green
    return
  fi

  local pid
  for pid in $pids; do
    if kill -9 "$pid" 2>/dev/null; then
      color "Process stopped: $pid" Green
    else
      color "Error on $pid (owned by another user? retry with sudo)" Red
    fi
  done
}

clear_incremental_cache() {
  title 'Clearing incremental Rust cache'
  local dir="$TARGET_DIR/debug/incremental"
  if [[ -d "$dir" ]]; then
    color "Removing $dir ..." Yellow
    if rm -rf -- "$dir"; then
      color 'Cache removed.' Green
    else
      color 'Removal failed (files owned by root? check with ls -l).' Red
    fi
  else
    color 'No incremental cache found.' Green
  fi
}

start_tauri_desktop() {
  color 'Launching Tauri...' Cyan
  CARGO_INCREMENTAL=0 pnpm tauri:dev
}

# ================= ANDROID =================

# Resolved lazily so the desktop entries work without an Android SDK.
ensure_adb() {
  [[ -n "$ADB" ]] && return 0
  if [[ -z "${ANDROID_HOME:-}" ]]; then
    color 'ANDROID_HOME is not set.' Red
    color "Set it with: export ANDROID_HOME=\"\$HOME/Android/Sdk\" (in ~/.bashrc)" Yellow
    wait_input
    return 1
  fi
  if [[ ! -x "$ANDROID_HOME/platform-tools/adb" ]]; then
    color "adb not found: $ANDROID_HOME/platform-tools/adb" Red
    wait_input
    return 1
  fi
  ADB="$ANDROID_HOME/platform-tools/adb"
}

# Restart the adb server so it picks up ADB_MDNS_OPENSCREEN.
restart_adb_server() {
  "$ADB" kill-server >/dev/null 2>&1
  "$ADB" start-server >/dev/null 2>&1
}

# Prints "id type" for each entry whose state is exactly "device"
# (not "unauthorized", "offline", "no permissions"...).
get_android_devices() {
  "$ADB" devices 2>&1 | tail -n +2 | while read -r id state rest; do
    if [[ -n "$id" && "$state" == 'device' && -z "$rest" ]]; then
      if [[ "$id" == *:* ]]; then echo "$id WiFi"; else echo "$id USB"; fi
    fi
  done
}

show_device_list() {
  title 'ADB devices'
  "$ADB" devices -l
  wait_input
}

wifi_pair() {
  title 'Wi-Fi pairing (Android 11+)'
  color 'IMPORTANT:' Yellow
  color "  - Keep the 'Pair device with pairing code' window OPEN on the phone" Yellow
  echo '    for the entire operation. Closing it invalidates the port and'
  echo "    pairing will fail with 'protocol fault'."
  color '  - The pairing port changes every time the window is reopened.' Yellow
  echo
  echo 'On the phone:'
  echo '  Settings > Developer options > Wireless debugging'
  echo "  > 'Pair device with pairing code'"
  echo
  local target code
  read -r -p 'IP:PORT_PAIRING (shown at the top of the window): ' target
  if [[ ! "$target" =~ $IP_PORT_RE ]]; then
    color 'Invalid IP:PORT format' Red
    wait_input
    return
  fi
  read -r -p 'Pairing code (6 digits shown below the port): ' code
  restart_adb_server
  color "adb pair $target" DarkGray
  if ! "$ADB" pair "$target" "$code"; then
    echo
    color 'Pairing failed. Check:' Red
    echo '  1. Is the pairing window still open on the phone?'
    echo "  2. Is the phone's IP on the same network as this PC?"
    echo '  3. Did you use the pairing port (not the connection port)?'
    echo '  4. Is the 6-digit code correct?'
  fi
  wait_input
}

wifi_connect() {
  title 'Wi-Fi connect'
  color 'On the phone: Wireless debugging > IP address & port' Yellow
  echo '(On Android 11+, the connection port differs from the pairing port.)'
  echo
  local target
  read -r -p 'IP:PORT_CONNECT (e.g. 192.168.1.10:39876): ' target
  if [[ ! "$target" =~ $IP_PORT_RE ]]; then
    color 'Invalid IP:PORT format' Red
    wait_input
    return
  fi
  color "adb connect $target" DarkGray
  "$ADB" connect "$target"
  wait_input
}

# Sets SELECTED_DEVICE on success; returns 1 otherwise.
select_device() {
  local -a ids types
  local id type
  while read -r id type; do
    ids+=("$id")
    types+=("$type")
  done < <(get_android_devices)

  if [[ ${#ids[@]} -eq 0 ]]; then
    color "No device in 'device' state." Red
    color 'Diagnostics:' Yellow
    echo '  - USB: cable plugged in? USB debugging enabled? Authorization granted (popup)?'
    echo "  - USB 'no permissions': add a udev rule for the phone (plugdev group)."
    echo '  - Wi-Fi: use [6] (pair) then [7] (connect) for Android 11+'
    echo
    "$ADB" devices
    wait_input
    return 1
  fi

  color 'Choose a device:' Cyan
  local i
  for i in "${!ids[@]}"; do
    echo "[$i] ${ids[$i]} [${types[$i]}]"
  done
  local choice
  read -r -p 'Number: ' choice
  if [[ ! "$choice" =~ ^[0-9]+$ ]] || ((10#$choice >= ${#ids[@]})); then
    color 'Invalid choice' Red
    wait_input
    return 1
  fi
  SELECTED_DEVICE="${ids[10#$choice]}"
}

start_tauri_android() {
  title 'Launching Tauri Android'
  local code
  if [[ $# -eq 0 ]]; then
    color 'Command: pnpm tauri:android:dev (first available device)' DarkGray
    pnpm tauri:android:dev
  else
    color "Command: pnpm tauri:android:dev \"$1\"" DarkGray
    pnpm tauri:android:dev "$1"
  fi
  code=$?
  echo
  color "[Tauri exited - code $code]" Yellow
  wait_input
}

# ================= MENU =================

while true; do
  title "Linux Dev Menu  ($PROJECT_ROOT)"
  color 'Desktop' Yellow
  echo '[1] Install dependencies'
  echo '[2] Clean port 5173'
  echo '[3] Launch Tauri'
  echo '[4] Clean incremental Rust cache'
  color 'Android' Yellow
  echo '[5] List ADB devices'
  echo '[6] Wi-Fi pair (Android 11+)'
  echo '[7] Wi-Fi connect (after pairing, or Android <= 10)'
  echo '[8] Launch Tauri on a specific device'
  echo '[9] Launch Tauri (first detected device/emulator)'
  echo '[10] Disconnect all (adb disconnect)'
  echo '[0] Quit'
  echo

  read -r -p 'Choice: ' choice || exit 0
  case "$choice" in
    1) install_dependencies; wait_input ;;
    2) clear_port; wait_input ;;
    3) start_tauri_desktop; wait_input ;;
    4) clear_incremental_cache; wait_input ;;
    5) ensure_adb && show_device_list ;;
    6) ensure_adb && wifi_pair ;;
    7) ensure_adb && wifi_connect ;;
    8) ensure_adb && select_device && start_tauri_android "$SELECTED_DEVICE" ;;
    9) ensure_adb && start_tauri_android ;;
    10) ensure_adb && { "$ADB" disconnect; wait_input; } ;;
    0) exit 0 ;;
    *) color 'Invalid choice' Red; sleep 1 ;;
  esac
done
