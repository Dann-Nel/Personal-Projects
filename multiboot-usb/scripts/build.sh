#!/usr/bin/env bash
# Builds the all-in-one multiboot USB: Ventoy + Hiren's BootCD PE + Clonezilla + Windows installer.
# Usage: sudo ./scripts/build.sh /dev/sdX /path/to/Windows.iso
# WARNING: /dev/sdX is erased.
set -euo pipefail

DEV="${1:?usage: build.sh /dev/sdX /path/to/Windows.iso}"
WINISO="${2:?usage: build.sh /dev/sdX /path/to/Windows.iso}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$ROOT/.work"
VENTOY_VER="${VENTOY_VER:-1.1.05}"
HBCD_URL="${HBCD_URL:-https://www.hirensbootcd.org/files/HBCD_PE_x64.iso}"
CLONEZILLA_URL="${CLONEZILLA_URL:?set CLONEZILLA_URL to the current amd64 stable .iso from https://clonezilla.org/downloads.php}"

[[ $EUID -eq 0 ]] || { echo "run as root"; exit 1; }
[[ -b "$DEV" ]] || { echo "$DEV is not a block device"; exit 1; }
[[ -f "$WINISO" ]] || { echo "$WINISO not found"; exit 1; }
[[ "$(lsblk -no RM "$DEV" | head -1 | tr -d ' ')" == "1" ]] || { echo "$DEV is not removable, refusing"; exit 1; }

mkdir -p "$WORK"
cd "$WORK"

# 1. Ventoy bootloader
if [[ ! -d ventoy-$VENTOY_VER ]]; then
  curl -fL -o ventoy.tgz "https://github.com/ventoy/Ventoy/releases/download/v$VENTOY_VER/ventoy-$VENTOY_VER-linux.tar.gz"
  tar xzf ventoy.tgz
fi

# 2. ISOs
mkdir -p iso
[[ -f iso/HBCD_PE_x64.iso ]]      || curl -fL -o iso/HBCD_PE_x64.iso "$HBCD_URL"
[[ -f iso/clonezilla-live.iso ]]  || curl -fL -o iso/clonezilla-live.iso "$CLONEZILLA_URL"
cp -n "$WINISO" iso/windows.iso

# 3. Confirm, then install Ventoy (-I install, -g GPT, -S secure boot support)
read -r -p "ERASE $DEV and install? type YES: " ok
[[ "$ok" == "YES" ]] || exit 1
(cd "ventoy-$VENTOY_VER" && ./Ventoy2Disk.sh -I -g -S "$DEV")

# 4. Copy content. Ventoy data partition is the first partition.
PART="${DEV}1"; [[ "$DEV" == *nvme* || "$DEV" == *mmcblk* ]] && PART="${DEV}p1"
MNT="$(mktemp -d)"
mount "$PART" "$MNT"
mkdir -p "$MNT/iso" "$MNT/ventoy"
cp -v iso/*.iso "$MNT/iso/"
cp -v "$ROOT/ventoy/ventoy.json" "$MNT/ventoy/ventoy.json"
sync
umount "$MNT"
rmdir "$MNT"
echo "Done. Boot the USB and pick an entry."
