# Multiboot USB: Hiren's BootCD PE + Clonezilla + Windows Installer

This is a Ventoy-based USB, not a new OS. Ventoy boots each ISO unmodified, so every app inside Hiren's BootCD PE is present.

## Menu
1. Hiren's BootCD PE x64 (Windows 11 PE with its bundled tools)
2. Clonezilla Live
3. Windows installer ISO (supplied by you)

## Build (Linux)
    export CLONEZILLA_URL=<amd64 stable iso url from clonezilla.org/downloads.php>
    sudo ./scripts/build.sh /dev/sdX /path/to/Windows.iso

Run `lsblk` first to find the correct device. The device is erased.

## Notes
- Windows ISO: download from microsoft.com/software-download (not redistributable, so it is not in this repo).
- Hiren's: https://www.hirensbootcd.org (current build is PE x64, UEFI only).
- Adding more ISOs: copy into /iso on the USB, then add an alias in ventoy/ventoy.json.
- Secure Boot: first boot shows MOK enrollment, choose Enroll key from disk, select ENROLL_THIS_KEY_IN_MOKMANAGER.cer.
