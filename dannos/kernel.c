#include "common.h"

u32 mem_upper_kb;
int boot_is_bios;

u32 slen(const char *s) { u32 n = 0; while (s[n]) n++; return n; }
int streq(const char *a, const char *b) { while (*a && *a == *b) { a++; b++; } return *a == *b; }
int startswith(const char *s, const char *p) { while (*p) if (*s++ != *p++) return 0; return 1; }
void utoa(u32 v, char *buf) {
    char t[12]; int n = 0;
    do { t[n++] = '0' + v % 10; v /= 10; } while (v);
    for (int i = 0; i < n; i++) buf[i] = t[n - 1 - i];
    buf[n] = 0;
}

void sys_reboot(void) {
    for (int i = 0; i < 100000 && (inb(0x64) & 2); i++) ;
    outb(0x64, 0xFE);
    struct { u16 limit; u32 base; } __attribute__((packed)) idt = {0, 0};
    __asm__ volatile("lidt %0; int3" : : "m"(idt));
    for (;;) __asm__ volatile("hlt");
}
/* One-shot handoff to GRUB. BIOS: a CMOS bit (cmostest). UEFI: a signed note in low RAM that
   survives the warm reset (memrw). GRUB clears it after reading, and falls back to the menu if it is absent. */
#define MAILBOX 0x1000
static const u32 mb_val[3] = {0x48495245, 0x434C4F4E, 0x57494E53};   /* HIRE CLON WINS */
void sys_boot_tool(int tool) {
    if (boot_is_bios) {
        outb(0x70, 0x40);              /* CMOS byte 0x40, bit n = tool n */
        outb(0x71, (u8)(1 << tool));
    } else {
        volatile u32 *mb = (volatile u32 *)MAILBOX;
        mb[0] = mb_val[tool];
        mb[1] = ~mb_val[tool];
    }
    sys_reboot();
}
void sys_shutdown(void) {
    outw(0x604, 0x2000); outw(0xB004, 0x2000); outw(0x4004, 0x3400);
    for (;;) __asm__ volatile("cli; hlt");
}

int shell_exec(const char *cmd, void (*out)(const char *)) {
    char b[16];
    if (streq(cmd, "help")) out("help clear about mem echo <text> reboot halt\n");
    else if (streq(cmd, "clear")) return 1;
    else if (streq(cmd, "about")) out("DannOS 0.4 - x86 hobby OS, BIOS+UEFI, GUI\n");
    else if (streq(cmd, "mem")) { utoa(mem_upper_kb / 1024 + 1, b); out(b); out(" MB\n"); }
    else if (startswith(cmd, "echo ")) { out(cmd + 5); out("\n"); }
    else if (streq(cmd, "reboot")) sys_reboot();
    else if (streq(cmd, "halt")) sys_shutdown();
    else if (cmd[0]) { out("unknown command: "); out(cmd); out("\n"); }
    return 0;
}

/* ---- VGA text fallback (BIOS only) ---- */
#define VGA ((volatile u16 *)0xB8000)
static int cx, cy;
static void vcur(void) { u16 p = cy * 80 + cx; outb(0x3D4, 14); outb(0x3D5, p >> 8); outb(0x3D4, 15); outb(0x3D5, p & 255); }
static void vclear(void) { for (int i = 0; i < 80 * 25; i++) VGA[i] = 0x0F00 | ' '; cx = cy = 0; vcur(); }
static void vputc(char c) {
    if (c == '\n') { cx = 0; cy++; }
    else if (c == '\b') { if (cx) { cx--; VGA[cy * 80 + cx] = 0x0F00 | ' '; } }
    else { VGA[cy * 80 + cx] = 0x0F00 | (u8)c; if (++cx == 80) { cx = 0; cy++; } }
    if (cy >= 25) {
        for (int i = 0; i < 80 * 24; i++) VGA[i] = VGA[i + 80];
        for (int i = 80 * 24; i < 80 * 25; i++) VGA[i] = 0x0F00 | ' ';
        cy = 24;
    }
    vcur();
}
static void vputs(const char *s) { while (*s) vputc(*s++); }
static void text_shell(void) {
    char buf[80]; int n; Event e;
    vclear(); vputs("DannOS 0.4 (text mode)\n");
    input_init(640, 480);
    for (;;) {
        vputs("dannos> "); n = 0;
        for (;;) {
            if (!input_poll(&e) || e.type != EV_KEY) continue;
            if (e.ch == '\n') { vputc('\n'); break; }
            if (e.ch == '\b') { if (n) { n--; vputc('\b'); } continue; }
            if (n < 78) { buf[n++] = e.ch; vputc(e.ch); }
        }
        buf[n] = 0;
        if (shell_exec(buf, vputs)) vclear();
    }
}

struct mbi {
    u32 flags, mem_lower, mem_upper, boot_device, cmdline, mods_count, mods_addr, syms[4],
        mmap_length, mmap_addr, drives_length, drives_addr, config_table, loader_name, apm_table,
        vbe_control_info, vbe_mode_info;
    u16 vbe_mode, vbe_interface_seg, vbe_interface_off, vbe_interface_len;
    u32 fb_addr_lo, fb_addr_hi, fb_pitch, fb_width, fb_height;
    u8 fb_bpp, fb_type;
} __attribute__((packed));

void kmain(u32 magic, struct mbi *m) {
    if (magic == 0x2BADB002 && (m->flags & 1)) mem_upper_kb = m->mem_upper;
    boot_is_bios = magic == 0x2BADB002 && (m->flags & 2);   /* GRUB passes a BIOS boot device on BIOS only */
    if (magic == 0x2BADB002 && (m->flags & (1u << 12)) && m->fb_type == 1 && m->fb_addr_hi == 0 &&
        gfx_init(m->fb_addr_lo, m->fb_pitch, m->fb_width, m->fb_height, m->fb_bpp)) {
        input_init(gfx_w, gfx_h);
        gui_run();
    }
    text_shell();
}
