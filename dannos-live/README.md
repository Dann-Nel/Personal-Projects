# DannOS Live

A Ubuntu 24.04 live desktop with the DannOS look. Clonezilla and Hiren's BootCD PE open in windows without a restart. Windows Setup restarts the PC into its installer.

## What runs where

| Tool | How it runs | Restart needed |
|---|---|---|
| Clonezilla | Native, in an xterm (`sudo clonezilla`) | No |
| Hiren's BootCD PE | QEMU window (q35, OVMF, real disks passed through, read-only by default) | No |
| Windows Setup | GRUB `next_entry` on the DANNOS partition, then reboot | Yes |

Windows Setup cannot run in a VM and leave the real PC bootable, so it stays a restart.

## Build

Needs root and these host packages: `debootstrap squashfs-tools xorriso mtools grub-pc-bin grub-efi-amd64-bin python3-pil`.

```
sudo ./build.sh all          # rootfs, overlay, image
sudo ./build.sh image        # repack only, after editing overlay/
```

Environment: `WORK` (default `./work`, needs about 6 GB), `OUT` (default `dannos-live.iso`), `MIRROR`.
Output is a hybrid BIOS and UEFI ISO of about 1.2 GB.

## USB stick

```
sudo scripts/make-usb.sh /dev/sdX dannos-live.iso HBCD_PE_x64.iso windows.iso
```

Layout: 1 MiB BIOS boot, 256 MiB FAT32 `DANNOS` (GRUB, theme, grubenv), exFAT `RESCUE` with `/live` and `/iso`.
Get Hiren's from hirensbootcd.org and a Windows ISO from Microsoft. Neither is bundled.

## Tested

- Image builds and boots to Xorg, Openbox, tint2 and the Rescue Hub (QEMU, direct kernel boot, TCG).
- Hub dialogs render. Open Clonezilla starts Clonezilla in a window.

## Not tested

- Hiren's launch with a real HBCD ISO, and disk pass-through on real hardware.
- GRUB boot of the ISO on BIOS and UEFI after the squashfs fix, and `scripts/make-usb.sh` on a real stick.
- Windows Setup handoff through `grubenv`.
- Speed: without `/dev/kvm` Hiren's runs under software emulation and is slow. Turn on VT-x or AMD-V.
- USB mouse in QEMU's `usb-tablet` did not respond in testing. PS/2 input worked. Check a USB mouse on real hardware.
