# DannOS 0.2

32-bit x86 hobby OS with a framebuffer GUI. Boots on BIOS and UEFI through GRUB.

## Build and run
    make              # builds dannos.iso (hybrid BIOS + UEFI)
    make run-bios     # qemu-system-i386
    make run-uefi     # qemu-system-x86_64 with OVMF (override path: make run-uefi OVMF=/path/OVMF.fd)

Build tools: gcc, nasm, ld, grub-mkrescue, grub-pc-bin, grub-efi-amd64-bin, xorriso, mtools, python3 with Pillow (font.h only).

## Write to USB
    sudo dd if=dannos.iso of=/dev/sdX bs=4M conv=fsync status=progress

## Layout
- boot.asm: multiboot header (requests 1024x768x32), stack, entry
- kernel.c: multiboot parsing, shell commands, power, VGA text fallback
- gfx.c: framebuffer, back buffer, font drawing, cursor
- input.c: PS/2 keyboard (with Shift) and mouse
- gui.c: desktop, taskbar, Start menu, draggable windows, terminal
- tools/genfont.py: generates font.h (8x16 from DejaVu Sans Mono)

## Limits
- Input is PS/2 only. USB keyboards and mice work only where the firmware emulates PS/2.
- Secure Boot must be off (GRUB image and kernel are unsigned).
- Needs a 32 bpp framebuffer between 640x480 and 1280x1024, otherwise it falls back to the VGA text shell (BIOS only).
- No filesystem, no multitasking, no networking.
