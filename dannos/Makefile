CFLAGS = -m32 -ffreestanding -fno-pic -fno-stack-protector -fno-builtin -mno-sse -mno-mmx -mno-sse2 -O2 -Wall -Wextra
OBJS = boot.o kernel.o gfx.o input.o gui.o
OVMF ?= /usr/share/ovmf/OVMF.fd

all: dannos.iso
font.h: tools/genfont.py
	python3 tools/genfont.py $@
boot.o: boot.asm
	nasm -f elf32 $< -o $@
%.o: %.c common.h font.h
	gcc $(CFLAGS) -c $< -o $@
dannos.bin: $(OBJS) linker.ld
	ld -m elf_i386 -z noexecstack --no-warn-rwx-segments -T linker.ld -nostdlib $(OBJS) -o $@
dannos.iso: dannos.bin iso/boot/grub/grub.cfg
	cp dannos.bin iso/boot/dannos.bin
	grub-mkrescue -o $@ iso 2>/dev/null
run-bios: dannos.iso
	qemu-system-i386 -m 256 -cdrom dannos.iso
run-uefi: dannos.iso
	qemu-system-x86_64 -m 256 -bios $(OVMF) -cdrom dannos.iso
clean:
	rm -f *.o dannos.bin dannos.iso iso/boot/dannos.bin
