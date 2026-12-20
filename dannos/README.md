# DannOS 0.4 Rescue USB

32-bit x86 hobby OS with a framebuffer GUI, plus a Rescue Hub that starts Hiren's BootCD PE, Clonezilla and Windows Setup. Boots on BIOS and UEFI through GRUB. Design notes: docs/ARCHITECTURE.md.

## Rescue USB
    make
    sudo scripts/make-usb.sh /dev/sdX HBCD_PE_x64.iso clonezilla-live-*.iso Win11.iso

Boot it, then open Rescue Hub on the desktop or pick a tool in the boot menu.
- BIOS: Open, then Restart now, boots the tool straight away (GRUB reads a CMOS flag the desktop sets).
- UEFI: same one click. The desktop leaves a signed note in RAM (0x1000) and warm-restarts, GRUB reads it with memrw and clears it. If firmware wipes RAM on reset, the boot menu opens and you pick the tool.
- Hiren's tools are the ones inside its PE image. DannOS only launches it.

Tested in QEMU (BIOS and UEFI/OVMF): desktop, Rescue Hub, confirm dialog and the one-click handoff (a missing ISO shows the fix message). Not tested: booting real Hiren's, Clonezilla and Windows images, and make-usb.sh on a real stick.

## Build and run
    make              # builds dannos.iso (hybrid BIOS + UEFI)
    make run-bios     # qemu-system-i386
    make run-uefi     # qemu-system-x86_64 with OVMF (override path: make run-uefi OVMF=/path/OVMF.fd)

Build tools: gcc, nasm, ld, grub-mkrescue, grub-pc-bin, grub-efi-amd64-bin, xorriso, mtools, python3 with Pillow and the Inter font (font.h only).

## Write to USB
    sudo dd if=dannos.iso of=/dev/sdX bs=4M conv=fsync status=progress

## Layout
- boot.asm: multiboot header (requests 1024x768x32), stack, entry
- kernel.c: multiboot parsing, shell commands, power, VGA text fallback
- gfx.c: framebuffer, anti-aliased rounded shapes, shadows, alpha blending, wallpaper, Inter text
- input.c: PS/2 keyboard (with Shift) and mouse
- gui.c: desktop, taskbar, Start menu, draggable windows, terminal
- tools/genfont.py: generates font.h (anti-aliased Inter and DejaVu Sans Mono glyphs, SIL OFL fonts)

## Limits
- Input is PS/2 only. USB keyboards and mice work only where the firmware emulates PS/2.
- Secure Boot must be off (GRUB image and kernel are unsigned).
- Needs a 32 bpp framebuffer between 640x480 and 1280x1024, otherwise it falls back to the VGA text shell (BIOS only).
- No filesystem, no multitasking, no networking.
