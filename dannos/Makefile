CFLAGS = -m32 -ffreestanding -fno-pic -fno-stack-protector -O2 -Wall -Wextra
all: dannos.iso
boot.o: boot.asm
	nasm -f elf32 $< -o $@
kernel.o: kernel.c
	gcc $(CFLAGS) -c $< -o $@
dannos.bin: boot.o kernel.o linker.ld
	ld -m elf_i386 -T linker.ld -nostdlib boot.o kernel.o -o $@
dannos.iso: dannos.bin iso/boot/grub/grub.cfg
	cp dannos.bin iso/boot/dannos.bin
	grub-mkrescue -o $@ iso 2>/dev/null
run: dannos.iso
	qemu-system-i386 -cdrom dannos.iso
clean:
	rm -f *.o dannos.bin dannos.iso iso/boot/dannos.bin
