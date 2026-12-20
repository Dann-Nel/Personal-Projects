#!/usr/bin/env bash
# Builds the DannOS Rescue USB from dannos-live.iso, Hiren's BootCD PE and a Windows ISO.
# Usage: sudo scripts/make-usb.sh /dev/sdX dannos-live.iso HBCD_PE_x64.iso windows.iso
# The device is erased.
set -euo pipefail
DEV="${1:?usage: make-usb.sh /dev/sdX dannos-live.iso hiren.iso windows.iso}"
LIVE="${2:?missing dannos-live.iso}"
HIREN="${3:?missing Hirens BootCD PE iso}"
WIN="${4:?missing Windows iso}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WIMBOOT_URL="${WIMBOOT_URL:-https://github.com/ipxe/wimboot/releases/latest/download/wimboot}"

[[ $EUID -eq 0 ]] || { echo "Run as root."; exit 1; }
[[ -b "$DEV" ]] || { echo "$DEV is not a block device."; exit 1; }
[[ "$(lsblk -dno RM "$DEV" | tr -d ' ')" == "1" || -n "${ALLOW_FIXED:-}" ]] || { echo "$DEV is not removable. Refusing. Set ALLOW_FIXED=1 to override."; exit 1; }
for f in "$LIVE" "$HIREN" "$WIN"; do [[ -f "$f" ]] || { echo "Missing $f"; exit 1; }; done
for t in sfdisk mkfs.vfat mkfs.exfat grub-install curl 7z; do command -v "$t" >/dev/null || { echo "Install $t first (7z: p7zip-full)."; exit 1; }; done

lsblk "$DEV"
read -r -p "Erase $DEV and build the Rescue USB? Type YES: " ok
[[ "$ok" == "YES" ]] || exit 1

# 1 BIOS boot, 2 DANNOS (FAT32: GRUB, theme, grubenv), 3 RESCUE (exFAT: /live and /iso, files over 4 GB)
sfdisk "$DEV" <<PT
label: gpt
size=1MiB, type=21686148-6449-6E6F-744E-656564454649
size=256MiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B
type=EBD0A0A2-B9E5-4433-87C0-68B6B72699C7
PT
partprobe "$DEV"; sleep 2
P() { [[ "$DEV" == *nvme* || "$DEV" == *mmcblk* || "$DEV" == *loop* ]] && echo "${DEV}p$1" || echo "${DEV}$1"; }
mkfs.vfat -F32 -n DANNOS "$(P 2)"
mkfs.exfat -L RESCUE "$(P 3)"

M="$(mktemp -d)"; D="$(mktemp -d)"; X="$(mktemp -d)"
trap 'umount "$M" "$D" 2>/dev/null || true; rm -rf "$M" "$D" "$X"' EXIT
mount "$(P 2)" "$M"
mkdir -p "$M/boot/grub"
grub-install --target=i386-pc --boot-directory="$M/boot" "$DEV"
grub-install --target=x86_64-efi --efi-directory="$M" --boot-directory="$M/boot" --removable --no-nvram
cp "$ROOT/grub/grub.cfg" "$M/boot/grub/grub.cfg"
cp -r "$ROOT/../dannos/iso/boot/grub/themes" "$M/boot/grub/"
grub-editenv "$M/boot/grub/grubenv" create
curl -fL -o "$M/boot/wimboot" "$WIMBOOT_URL"

# Pull /live out of the ISO (kernel, initrd, squashfs).
7z x -y -o"$X" "$LIVE" 'live/*' >/dev/null
mount "$(P 3)" "$D"
mkdir -p "$D/live" "$D/iso"
cp -v "$X"/live/* "$D/live/"
cp -v "$HIREN" "$D/iso/HBCD_PE_x64.iso"
cp -v "$WIN"   "$D/iso/windows.iso"
sync
echo "Done. Boot the USB. DannOS Desktop opens the Rescue Hub."
