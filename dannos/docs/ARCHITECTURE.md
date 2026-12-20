# Rescue USB architecture

## 1. Requirements
Functional
- F1 One USB stick boots on BIOS and UEFI PCs.
- F2 One graphical front door that offers Hiren's BootCD PE, Clonezilla and a Windows installer.
- F3 Hiren's own tools stay available unmodified (they live inside its PE image).
- F4 Every tool failure explains what is missing and how to fix it.

Non-functional
- N1 Menu visible in under 10 seconds on a 2015-era PC.
- N2 No tool image is modified, so each vendor's updates drop in by replacing one file.
- N3 Windows ISOs exceed 4 GB, so the data partition cannot be FAT32.
- N4 Nothing writes to the target PC's disks until the user starts a tool.

Constraints
- Hiren's PE and Windows Setup are Windows PE images. They cannot run inside DannOS (no drivers, no Win32), so DannOS must hand control to them.
- Windows ISO and Hiren's tools are not redistributable here. The builder takes them as inputs.

## 2. Design
```
 power on
    |
 GRUB 2 (BIOS core in partition 1, EFI app in partition 2)   themed menu, 4 entries
    |-- DannOS Desktop  ---> dannos.bin (multiboot, framebuffer GUI)
    |                          '-- Rescue Hub: 3 tool cards -> confirm -> set CMOS flag -> restart
    |                                  BIOS: GRUB reads flag, boots the tool with no menu
    |                                  UEFI: menu stays open, user picks the tool
    |-- Hiren's BootCD PE ---> loopback ISO + wimboot (bcd, boot.sdi, boot.wim)
    |-- Clonezilla        ---> loopback ISO + vmlinuz/initrd, findiso=
    '-- Windows Setup     ---> loopback ISO + wimboot

 Disk layout (GPT)
   p1  1 MiB    BIOS boot (GRUB core)
   p2  256 MiB  FAT32 DANNOS : /boot/grub, themes, dannos.bin, wimboot, EFI/BOOT/BOOTX64.EFI
   p3  rest     exFAT RESCUE : /iso/HBCD_PE_x64.iso, /iso/clonezilla.iso, /iso/windows.iso
```

## 3. Decisions and trade-offs
| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| Boot manager | GRUB 2 | Ventoy | One tree for DannOS, theme and handoff logic. Ventoy boots any ISO more reliably, so switch if loopback entries fail on a given ISO. |
| Windows PE launch | wimboot | Chainload ISO boot sectors | Works from loopback on both firmware types without extracting files. |
| Data partition | exFAT | NTFS, FAT32 | Files over 4 GB, and GRUB ships an exfat driver. |
| One-click handoff | CMOS flag, BIOS only | EFI variable, GRUB env file | GRUB has `cmostest` on BIOS only. A FAT or EFI variable writer inside DannOS is a larger job. |
| Launcher UI | DannOS desktop plus GRUB theme | GUI only | The theme gives UEFI users the same choices when the handoff is unavailable. |

## 4. UI rules applied (framebuffer GUI and GRUB theme)
- Two weights only: Regular and Bold (GRUB titles). DannOS has one weight, so hierarchy comes from size and colour.
- Three sizes by role: 32 px title (2x in DannOS), 16 px body, 16 px muted for secondary text. Nothing under 16 px.
- One accent colour, #2D6CDF. No violet. Muted text #5A6270 on white or #9AA3B2 on #101418.
- Buttons begin with a verb and name the object: Open Clonezilla, Restart now, Stay in DannOS.
- The confirm dialog states the consequence and names both outcomes instead of OK and Cancel.
- Errors say what is missing, where it should be and what to do next.

## 5. Risks and what to revisit
- Untested here with real images: the Hiren's, Clonezilla and Windows entries. They were only run against a missing-ISO case. Test each on real hardware and under QEMU before relying on them.
- CMOS byte 0x40 may be used by some firmware. If a board resets its CMOS, move the flag byte or use Ventoy.
- No USB HID driver in DannOS. A PC with USB-only input and no PS/2 emulation needs the GRUB menu path.
- Secure Boot must be off. Signing GRUB and the kernel is the next step.
- Replace the CMOS flag with a small FAT driver plus grubenv writer if UEFI one-click launch matters.
