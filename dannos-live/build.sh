#!/usr/bin/env bash
# Builds the DannOS Linux live system (Ubuntu 24.04 base) and a hybrid BIOS+UEFI ISO.
# Usage: sudo ./build.sh [rootfs|overlay|image|all]     Run on Ubuntu or Debian as root.
# Env: WORK (build dir, needs ~10 GB), OUT (iso path), MIRROR
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/work}"
ROOTFS="$WORK/rootfs"
OUT="${OUT:-$HERE/dannos-live.iso}"
SUITE=noble
MIRROR="${MIRROR:-http://archive.ubuntu.com/ubuntu}"
[[ $EUID -eq 0 ]] || { echo "Run as root."; exit 1; }
for t in debootstrap mksquashfs grub-mkrescue python3; do command -v "$t" >/dev/null || { echo "Install $t first."; exit 1; }; done

PACKAGES="linux-image-generic initramfs-tools live-boot live-boot-initramfs-tools systemd-sysv udev dbus sudo
 xserver-xorg-core xserver-xorg-legacy xserver-xorg-input-libinput xserver-xorg-video-fbdev xserver-xorg-video-vesa xinit x11-xserver-utils
 openbox tint2 feh xterm python3 python3-gi gir1.2-gtk-3.0 fonts-inter fonts-dejavu-core
 qemu-system-x86 qemu-utils ovmf clonezilla partclone ntfs-3g dosfstools exfatprogs e2fsprogs parted gdisk
 pciutils usbutils kmod iproute2 isc-dhcp-client grub-common locales ca-certificates"

mounts()   { mount -t proc proc "$ROOTFS/proc"; mount -t sysfs sys "$ROOTFS/sys"; mount --bind /dev "$ROOTFS/dev"; mount -t devpts devpts "$ROOTFS/dev/pts"; }
unmounts() { for m in dev/pts dev sys proc; do umount -l "$ROOTFS/$m" 2>/dev/null || true; done; }
in_root()  { chroot "$ROOTFS" /usr/bin/env -i HOME=/root PATH=/usr/sbin:/usr/bin:/sbin:/bin DEBIAN_FRONTEND=noninteractive LANG=C "$@"; }

stage_rootfs() {
    mkdir -p "$WORK"
    [[ -d "$ROOTFS/etc" ]] || debootstrap --variant=minbase "$SUITE" "$ROOTFS" "$MIRROR"
    cat > "$ROOTFS/etc/apt/sources.list" <<S
deb $MIRROR $SUITE main universe
deb $MIRROR $SUITE-updates main universe
deb http://security.ubuntu.com/ubuntu $SUITE-security main universe
S
    echo "dannos" > "$ROOTFS/etc/hostname"
    trap unmounts EXIT; mounts
    in_root apt-get update
    # shellcheck disable=SC2086
    in_root apt-get install -y --no-install-recommends $PACKAGES
    in_root apt-get clean
    unmounts; trap - EXIT
}

stage_overlay() {
    cp -a "$HERE/overlay/." "$ROOTFS/"
    mkdir -p "$ROOTFS/usr/share/dannos"
    python3 "$HERE/scripts/make-wallpaper.py" "$ROOTFS/usr/share/dannos/wallpaper.png"
    chmod 755 "$ROOTFS"/usr/local/bin/dannos-*
    trap unmounts EXIT; mounts
    in_root bash -c 'id dannos >/dev/null 2>&1 || useradd -m -s /bin/bash -G sudo,video,input,audio,disk,kvm dannos'
    in_root bash -c 'echo "dannos ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/dannos && chmod 440 /etc/sudoers.d/dannos'
    in_root bash -c 'mkdir -p /home/dannos/.config/openbox && cp /etc/xdg/openbox/rc.xml /home/dannos/.config/openbox/rc.xml'
    in_root python3 - <<'PY'
import re
p = "/home/dannos/.config/openbox/rc.xml"
s = open(p).read()
s = re.sub(r"(<theme>\s*<name>)[^<]*(</name>)", r"\1DannOS\2", s, count=1)
s = re.sub(r'(<font place="[^"]*">\s*<name>)[^<]*(</name>)', r"\1Inter\2", s)
open(p, "w").write(s)
PY
    in_root bash -c 'chown -R dannos:dannos /home/dannos'
    in_root bash -c 'systemctl enable systemd-networkd systemd-resolved 2>/dev/null || true'
    in_root bash -c 'sed -i "s/^allowed_users=.*/allowed_users=anybody/" /etc/X11/Xwrapper.config 2>/dev/null || echo allowed_users=anybody > /etc/X11/Xwrapper.config; echo needs_root_rights=yes >> /etc/X11/Xwrapper.config'
    in_root update-initramfs -u
    unmounts; trap - EXIT
}

stage_image() {
    local img="$WORK/image"
    rm -rf "$img"; mkdir -p "$img/live" "$img/boot/grub"
    cp -L "$ROOTFS"/boot/vmlinuz-* "$img/live/vmlinuz"
    cp -L "$ROOTFS"/boot/initrd.img-* "$img/live/initrd.img"
    rm -rf "$ROOTFS"/var/lib/apt/lists/* "$ROOTFS"/var/cache/apt/*.bin "$ROOTFS"/tmp/*
    mkdir -p "$ROOTFS"/{proc,sys,dev,run,tmp}
    mksquashfs "$ROOTFS" "$img/live/filesystem.squashfs" -comp zstd -Xcompression-level 12 -noappend \
        -wildcards -e 'boot/vmlinuz-*' 'boot/initrd.img-*'
    cp "$HERE/grub/grub.cfg" "$img/boot/grub/grub.cfg"
    cp -r "$HERE/../dannos/iso/boot/grub/themes" "$img/boot/grub/"
    grub-mkrescue -o "$OUT" "$img" 2>/dev/null
    ls -lh "$OUT"
}

case "${1:-all}" in
    rootfs) stage_rootfs ;;
    overlay) stage_overlay ;;
    image) stage_image ;;
    all) stage_rootfs; stage_overlay; stage_image ;;
    *) echo "usage: $0 [rootfs|overlay|image|all]"; exit 1 ;;
esac
