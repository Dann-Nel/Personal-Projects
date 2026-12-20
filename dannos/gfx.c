#include "common.h"
#include "font.h"

#define MAXW 1280
#define MAXH 1024
int gfx_w, gfx_h;
static u32 *fb;
static u32 pitch_px;
static u32 bb[MAXW * MAXH];

void *memcpy(void *d, const void *s, u32 n) {
    void *r = d;
    __asm__ volatile("cld; rep movsb" : "+D"(d), "+S"(s), "+c"(n) : : "memory");
    return r;
}
void *memset(void *d, int c, u32 n) {
    void *r = d;
    __asm__ volatile("cld; rep stosb" : "+D"(d), "+c"(n) : "a"(c) : "memory");
    return r;
}

int gfx_init(u32 addr, u32 pitch, u32 w, u32 h, u32 bpp) {
    if (bpp != 32 || w > MAXW || h > MAXH || w < 640 || h < 480) return 0;
    fb = (u32 *)addr;
    pitch_px = pitch / 4;
    gfx_w = (int)w;
    gfx_h = (int)h;
    return 1;
}

void gfx_fill(int x, int y, int w, int h, u32 c) {
    int x0 = x < 0 ? 0 : x, y0 = y < 0 ? 0 : y;
    int x1 = x + w > gfx_w ? gfx_w : x + w, y1 = y + h > gfx_h ? gfx_h : y + h;
    for (int j = y0; j < y1; j++)
        for (int i = x0; i < x1; i++) bb[j * gfx_w + i] = c;
}
void gfx_frame(int x, int y, int w, int h, u32 c) {
    gfx_fill(x, y, w, 1, c);
    gfx_fill(x, y + h - 1, w, 1, c);
    gfx_fill(x, y, 1, h, c);
    gfx_fill(x + w - 1, y, 1, h, c);
}
void gfx_char(int x, int y, char ch, u32 fg) {
    if (ch < 32 || ch > 126) return;
    const unsigned char *g = font8x16[ch - 32];
    for (int j = 0; j < 16; j++) {
        int py = y + j;
        if (py < 0 || py >= gfx_h) continue;
        for (int i = 0; i < 8; i++) {
            int px = x + i;
            if (px < 0 || px >= gfx_w) continue;
            if (g[j] & (0x80 >> i)) bb[py * gfx_w + px] = fg;
        }
    }
}
void gfx_text(int x, int y, const char *s, u32 fg) {
    for (; *s; s++, x += 8) gfx_char(x, y, *s, fg);
}
void gfx_background(void) {
    for (int j = 0; j < gfx_h; j++) {
        u32 r = 0x10 + (0x08 * j) / gfx_h;
        u32 g = 0x30 + (0x30 * (gfx_h - j)) / gfx_h;
        u32 b = 0x60 + (0x50 * (gfx_h - j)) / gfx_h;
        u32 c = (r << 16) | (g << 8) | b;
        for (int i = 0; i < gfx_w; i++) bb[j * gfx_w + i] = c;
    }
}

static const char *arrow[] = {
    "X           ", "XX          ", "X.X         ", "X..X        ", "X...X       ", "X....X      ",
    "X.....X     ", "X......X    ", "X.......X   ", "X........X  ", "X.....XXXXX ", "X..X..X     ",
    "X.X X..X    ", "XX  X..X    ", "X    X..X   ", "     X..X   ", "      X..X  ", "      XXXX  ", 0};
void gfx_cursor(int x, int y) {
    for (int j = 0; arrow[j]; j++)
        for (int i = 0; arrow[j][i]; i++) {
            char c = arrow[j][i];
            int px = x + i, py = y + j;
            if (c == ' ' || px < 0 || py < 0 || px >= gfx_w || py >= gfx_h) continue;
            bb[py * gfx_w + px] = c == 'X' ? 0x000000 : 0xFFFFFF;
        }
}
void gfx_flip(void) {
    for (int j = 0; j < gfx_h; j++) memcpy(fb + j * pitch_px, bb + j * gfx_w, (u32)gfx_w * 4);
}

void gfx_text2(int x, int y, const char *s, u32 fg) {
    for (; *s; s++, x += 16) {
        char ch = *s;
        if (ch < 32 || ch > 126) continue;
        const unsigned char *g = font8x16[ch - 32];
        for (int j = 0; j < 16; j++)
            for (int i = 0; i < 8; i++)
                if (g[j] & (0x80 >> i)) gfx_fill(x + i * 2, y + j * 2, 2, 2, fg);
    }
}
void gfx_dim(void) {
    for (int i = 0; i < gfx_w * gfx_h; i++) bb[i] = (bb[i] >> 1) & 0x7F7F7F;
}
