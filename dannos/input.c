#include "common.h"

static const char lo[58] = {0, 27, '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '\b', '\t',
    'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\n', 0,
    'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', '\'', '`', 0, '\\',
    'z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/', 0, '*', 0, ' '};
static const char up[58] = {0, 27, '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', '+', '\b', '\t',
    'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '{', '}', '\n', 0,
    'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ':', '"', '~', 0, '|',
    'Z', 'X', 'C', 'V', 'B', 'N', 'M', '<', '>', '?', 0, '*', 0, ' '};

static int shift, ext, mstate, mx, my, mbtn, sw, sh, mouse_ok;
static u8 pkt[3];

static int wait_w(void) { for (int i = 0; i < 100000; i++) if (!(inb(0x64) & 2)) return 1; return 0; }
static int wait_r(void) { for (int i = 0; i < 100000; i++) if (inb(0x64) & 1) return 1; return 0; }
static void mouse_cmd(u8 c) {
    if (wait_w()) outb(0x64, 0xD4);
    if (wait_w()) outb(0x60, c);
    if (wait_r()) inb(0x60); /* ACK */
}

void input_init(int w, int h) {
    sw = w; sh = h; mx = w / 2; my = h / 2;
    while (inb(0x64) & 1) inb(0x60);       /* drain */
    if (wait_w()) outb(0x64, 0xA8);        /* enable aux port */
    if (wait_w()) outb(0x64, 0x20);        /* read config */
    u8 cfg = wait_r() ? inb(0x60) : 0;
    cfg &= (u8)~0x20;                      /* enable aux clock */
    if (wait_w()) outb(0x64, 0x60);
    if (wait_w()) outb(0x60, cfg);
    mouse_cmd(0xF6);                       /* defaults */
    mouse_cmd(0xF4);                       /* enable streaming */
    mouse_ok = 1;
}

int input_poll(Event *e) {
    for (;;) {
        u8 st = inb(0x64);
        if (!(st & 1)) return 0;
        u8 d = inb(0x60);
        if (st & 0x20) {
            if (!mouse_ok) continue;
            if (mstate == 0 && !(d & 8)) continue; /* resync */
            pkt[mstate++] = d;
            if (mstate < 3) continue;
            mstate = 0;
            int dx = pkt[1] - ((pkt[0] << 4) & 0x100);
            int dy = pkt[2] - ((pkt[0] << 3) & 0x100);
            mx += dx; my -= dy;
            if (mx < 0) mx = 0;
            if (my < 0) my = 0;
            if (mx >= sw) mx = sw - 1;
            if (my >= sh) my = sh - 1;
            mbtn = pkt[0] & 7;
            e->type = EV_MOUSE; e->mx = mx; e->my = my; e->btn = mbtn;
            return 1;
        }
        if (d == 0xE0) { ext = 1; continue; }
        if (ext) { ext = 0; continue; }
        if (d == 0x2A || d == 0x36) { shift = 1; continue; }
        if (d == 0xAA || d == 0xB6) { shift = 0; continue; }
        if (d & 0x80 || d >= 58) continue;
        char c = shift ? up[d] : lo[d];
        if (!c) continue;
        e->type = EV_KEY; e->ch = c;
        return 1;
    }
}
