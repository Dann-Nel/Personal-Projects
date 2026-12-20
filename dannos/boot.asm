; Multiboot v1 header (requests a 1024x768x32 linear framebuffer) and entry point
MAGIC   equ 0x1BADB002
FLAGS   equ (1<<0) | (1<<1) | (1<<2)   ; page align, memory info, video mode
CHECK   equ -(MAGIC + FLAGS)

section .multiboot
align 4
dd MAGIC
dd FLAGS
dd CHECK
dd 0, 0, 0, 0, 0       ; a.out address fields (unused)
dd 0                   ; linear graphics mode
dd 1024, 768, 32

section .bss
align 16
stack_bottom: resb 65536
stack_top:

section .text
global _start
extern kmain
_start:
    mov esp, stack_top
    push ebx
    push eax
    call kmain
.hang:
    cli
    hlt
    jmp .hang

section .note.GNU-stack noalloc noexec nowrite progbits
