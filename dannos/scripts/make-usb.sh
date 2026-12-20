#!/usr/bin/env bash
# Builds the Rescue USB: DannOS + GRUB menu (BIOS and UEFI) + Hiren's BootCD PE + Clonezilla + Windows Setup.
# Usage: sudo scripts/make-usb.sh /dev/sdX hiren.iso clonezilla.iso windows.iso
# The device is erased. Run `make` first.
set -euo pipefail

DEV="${1:?usage: make-usb.sh /dev/sdX hiren.iso clonezilla.iso windows.iso}"
HIREN="${2:?missing Hirens BootCD PE iso}"
CLONE="${3:?missing Clonezilla iso}"
WIN="${4:?missing Windows iso}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WIMBOOT_URL="${WIMBOOT_URL:-https://github.com/ipxe/wimboot/releases/latest/download/wimboot}"

[[ $EUID -eq 0 ]] || { echo "Run as root."; exit 1; }
[[ -b "$DEV" ]] || { echo "$DEV is not a block device."; exit 1; }
[[ "$(lsblk -dno RM "$DEV" | tr -d ' ')" == "1" || -n "${ALLOW_FIXED:-}" ]] || { echo "$DEV is not removable. Refusing. Set ALLOW_FIXED=1 to override."; exit 1; }
for f in "$HIREN" "$CLONE" "$WIN" "$ROOT/dannos.bin"; do [[ -f "$f" ]] || { echo "Missing $f"; exit 1; }; done
for t in sfdisk mkfs.vfat mkfs.exfat grub-install curl; do command -v "$t" >/dev/null || { echo "Install $t first."; exit 1; }; done

lsblk "$DEV"
read -r -p "Erase $DEV and build the Rescue USB? Type YES: " ok
[[ "$ok" == "YES" ]] || exit 1

# 1 BIOS boot (GRUB core), 2 ESP + boot files (FAT32), 3 RESCUE (exFAT, holds the ISOs: Windows ISOs exceed 4 GB)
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

M="$(mktemp -d)"; D="$(mktemp -d)"
trap 'umount "$M" "$D" 2>/dev/null || true; rmdir "$M" "$D" 2>/dev/null || true' EXIT
mount "$(P 2)" "$M"
mkdir -p "$M/boot/grub"
grub-install --target=i386-pc --boot-directory="$M/boot" "$DEV"
grub-install --target=x86_64-efi --efi-directory="$M" --boot-directory="$M/boot" --removable --no-nvram
cp -r "$ROOT/iso/boot/grub/grub.cfg" "$ROOT/iso/boot/grub/themes" "$M/boot/grub/"
cp "$ROOT/dannos.bin" "$M/boot/dannos.bin"
curl -fL -o "$M/boot/wimboot" "$WIMBOOT_URL"

mount "$(P 3)" "$D"
mkdir -p "$D/iso"
cp -v "$HIREN" "$D/iso/HBCD_PE_x64.iso"
cp -v "$CLONE" "$D/iso/clonezilla.iso"
cp -v "$WIN"   "$D/iso/windows.iso"
sync
echo "Done. Boot the USB, then open Rescue Hub on the DannOS desktop or pick a tool in the menu."
