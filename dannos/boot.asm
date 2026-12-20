; Multiboot v1 header and entry point
MBALIGN equ 1<<0
MEMINFO equ 1<<1
MAGIC   equ 0x1BADB002
FLAGS   equ MBALIGN | MEMINFO
CHECK   equ -(MAGIC + FLAGS)

section .multiboot
align 4
dd MAGIC
dd FLAGS
dd CHECK

section .bss
align 16
stack_bottom: resb 16384
stack_top:

section .text
global _start
extern kmain
_start:
    mov esp, stack_top
    push ebx            ; multiboot info pointer
    push eax            ; multiboot magic
    call kmain
.hang:
    cli
    hlt
    jmp .hang
