#include "common.h"
#include "font.h"

#define MAXW 1280
#define MAXH 1024
int gfx_w, gfx_h;
static u32 *fb;
static u32 pitch_px;
static u32 bb[MAXW * MAXH];     /* scene */
static u32 wall[MAXW * MAXH];   /* wallpaper, built once */

void *memcpy(void *d, const void *s, u32 n) {
    void *r = d; u32 q = n >> 2;
    __asm__ volatile("cld; rep movsl" : "+D"(d), "+S"(s), "+c"(q) : : "memory");
    n &= 3;
    __asm__ volatile("rep movsb" : "+D"(d), "+S"(s), "+c"(n) : : "memory");
    return r;
}
void *memset(void *d, int c, u32 n) {
    void *r = d;
    __asm__ volatile("cld; rep stosb" : "+D"(d), "+c"(n) : "a"(c) : "memory");
    return r;
}

/* a is 0..256 */
u32 gfx_mix(u32 d, u32 s, u32 a) {
    u32 rb = (((d & 0xFF00FF) * (256 - a) + (s & 0xFF00FF) * a) >> 8) & 0xFF00FF;
    u32 g = (((d & 0x00FF00) * (256 - a) + (s & 0x00FF00) * a) >> 8) & 0x00FF00;
    return rb | g;
}
#define mix gfx_mix

static u32 isqrt(u32 v) {
    u32 r = 0, b = 1u << 30;
    while (b > v) b >>= 2;
    while (b) { if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; }
    return r;
}
static u32 hash2(u32 x, u32 y) {
    u32 h = x * 374761393u + y * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return h ^ (h >> 16);
}

static void make_wallpaper(void) {
    struct { int cx, cy, r; u32 col; int str; } g[3] = {
        {gfx_w * 18 / 100, gfx_h * 20 / 100, (gfx_w > gfx_h ? gfx_w : gfx_h) * 70 / 100, 0x2D6CDF, 150},
        {gfx_w * 88 / 100, gfx_h * 90 / 100, (gfx_w > gfx_h ? gfx_w : gfx_h) * 60 / 100, 0x0FA3A3, 105},
        {gfx_w * 72 / 100, gfx_h * 4 / 100, (gfx_w > gfx_h ? gfx_w : gfx_h) * 40 / 100, 0x1E4FB8, 80},
    };
    for (int j = 0; j < gfx_h; j++) {
        u32 base = mix(0x0F1626, 0x090D17, (u32)(j * 256 / gfx_h));
        for (int i = 0; i < gfx_w; i++) {
            u32 c = base;
            for (int k = 0; k < 3; k++) {
                int dx = i - g[k].cx, dy = j - g[k].cy;
                u32 d2 = (u32)(dx * dx + dy * dy), r2 = (u32)(g[k].r * g[k].r);
                if (d2 >= r2) continue;
                u32 t = ((r2 - d2) << 8) / r2;
                u32 a = ((t * t) >> 8) * (u32)g[k].str >> 8;
                c = mix(c, g[k].col, a);
            }
            u32 n = hash2((u32)i, (u32)j) & 3;           /* dither against banding */
            if (n == 0 && (c & 0xFF) > 0) c -= 0x010101;
            else if (n == 3 && (c & 0xFF) < 0xFE) c += 0x010101;
            wall[j * gfx_w + i] = c;
        }
    }
}

int gfx_init(u32 addr, u32 pitch, u32 w, u32 h, u32 bpp) {
    if (bpp != 32 || w > MAXW || h > MAXH || w < 640 || h < 480) return 0;
    fb = (u32 *)addr;
    pitch_px = pitch / 4;
    gfx_w = (int)w;
    gfx_h = (int)h;
    make_wallpaper();
    return 1;
}
void gfx_background(void) { memcpy(bb, wall, (u32)gfx_w * (u32)gfx_h * 4); }

/* ---- rectangles ---- */
static void span(int j, int x0, int x1, u32 c, int a) {
    if (j < 0 || j >= gfx_h) return;
    if (x0 < 0) x0 = 0;
    if (x1 > gfx_w) x1 = gfx_w;
    u32 *p = bb + j * gfx_w;
    if (a >= 256) for (int i = x0; i < x1; i++) p[i] = c;
    else for (int i = x0; i < x1; i++) p[i] = mix(p[i], c, (u32)a);
}
void gfx_rect(int x, int y, int w, int h, u32 c, int a) {
    for (int j = y; j < y + h; j++) span(j, x, x + w, c, a);
}

/* coverage 0..256 of pixel (px,py) in a rounded rect */
static int cov(int px, int py, int x, int y, int w, int h, int r) {
    if (px < x || py < y || px >= x + w || py >= y + h) return 0;
    int cx, cy;
    if (px < x + r) cx = x + r; else if (px >= x + w - r) cx = x + w - r; else return 256;
    if (py < y + r) cy = y + r; else if (py >= y + h - r) cy = y + h - r; else return 256;
    int dx = cx * 16 - (px * 16 + 8), dy = cy * 16 - (py * 16 + 8);
    if (dx < 0) dx = -dx;
    if (dy < 0) dy = -dy;
    int d = (int)isqrt((u32)(dx * dx + dy * dy));
    int c = r * 16 - d + 8;
    if (c <= 0) return 0;
    if (c >= 16) return 256;
    return c * 16;
}
static void px_a(int i, int j, u32 c, int a) {
    if (i < 0 || j < 0 || i >= gfx_w || j >= gfx_h || a <= 0) return;
    u32 *p = &bb[j * gfx_w + i];
    *p = a >= 256 ? c : mix(*p, c, (u32)a);
}

void gfx_rrect_grad(int x, int y, int w, int h, int r, u32 c1, u32 c2, int a) {
    if (w <= 0 || h <= 0) return;
    if (r * 2 > w) r = w / 2;
    if (r * 2 > h) r = h / 2;
    for (int j = y; j < y + h; j++) {
        if (j < 0 || j >= gfx_h) continue;
        u32 c = c1 == c2 ? c1 : mix(c1, c2, (u32)((j - y) * 256 / h));
        if (j >= y + r && j < y + h - r) { span(j, x, x + w, c, a); continue; }
        span(j, x + r, x + w - r, c, a);
        for (int i = x; i < x + r; i++) px_a(i, j, c, cov(i, j, x, y, w, h, r) * a >> 8);
        for (int i = x + w - r; i < x + w; i++) px_a(i, j, c, cov(i, j, x, y, w, h, r) * a >> 8);
    }
}
void gfx_rrect(int x, int y, int w, int h, int r, u32 c, int a) { gfx_rrect_grad(x, y, w, h, r, c, c, a); }

void gfx_rrect_border(int x, int y, int w, int h, int r, u32 c, int a) {
    if (w < 4 || h < 4) return;
    if (r * 2 > w) r = w / 2;
    if (r * 2 > h) r = h / 2;
    for (int j = y; j < y + h; j++) {
        if (j < 0 || j >= gfx_h) continue;
        if (j >= y + r && j < y + h - r) {
            px_a(x, j, c, a); px_a(x + w - 1, j, c, a);
            continue;
        }
        for (int i = x; i < x + w; i++) {
            int o = cov(i, j, x, y, w, h, r), n = cov(i, j, x + 1, y + 1, w - 2, h - 2, r > 0 ? r - 1 : 0);
            int v = o - n;
            if (v > 0) px_a(i, j, c, v * a >> 8);
        }
    }
}

void gfx_shadow(int x, int y, int w, int h, int r, int s) {
    for (int i = 0; i < 8; i++) {
        int g = (7 - i) * 3;
        gfx_rrect(x - g, y - g + 8, w + 2 * g, h + 2 * g, r + g, 0x000000, s);
    }
}

/* ---- text ---- */
void gfx_char(const Font *f, int x, int y, char ch, u32 c) {
    if (ch < 32 || ch > 126) return;
    const Glyph *g = &f->g[ch - 32];
    if (!g->w) return;
    int gx = x + g->xo, gy = y + f->asc + g->yo;
    const u8 *d = f->d + g->off;
    for (int j = 0; j < g->h; j++) {
        int py = gy + j;
        if (py < 0 || py >= gfx_h) continue;
        for (int i = 0; i < g->w; i++) {
            int a = d[j * g->w + i], pxx = gx + i;
            if (!a || pxx < 0 || pxx >= gfx_w) continue;
            u32 *p = &bb[py * gfx_w + pxx];
            *p = mix(*p, c, (u32)(a + (a >> 7)));
        }
    }
}
int gfx_text_w(const Font *f, const char *s) {
    int pen = 0;
    for (; *s; s++) if (*s >= 32 && *s <= 126) pen += f->g[*s - 32].adv16;
    return (pen + 8) >> 4;
}
int gfx_text(const Font *f, int x, int y, const char *s, u32 c) {
    int pen = x * 16;
    for (; *s; s++) {
        if (*s < 32 || *s > 126) continue;
        gfx_char(f, (pen + 8) >> 4, y, *s, c);
        pen += f->g[*s - 32].adv16;
    }
    return (pen - x * 16 + 8) >> 4;
}

void gfx_dim(int a) {
    for (int i = 0; i < gfx_w * gfx_h; i++) bb[i] = mix(bb[i], 0x000000, (u32)a);
}

/* ---- presenting ---- */
static int cur_x = -100, cur_y = -100;
#define CUR_W 16
#define CUR_H 24
static const char *arrow[] = {
    "X           ", "XX          ", "X.X         ", "X..X        ", "X...X       ", "X....X      ",
    "X.....X     ", "X......X    ", "X.......X   ", "X........X  ", "X.....XXXXX ", "X..X..X     ",
    "X.X X..X    ", "XX  X..X    ", "X    X..X   ", "     X..X   ", "      X..X  ", "      XXXX  ", 0};

void gfx_flip(void) {
    for (int j = 0; j < gfx_h; j++) memcpy(fb + j * pitch_px, bb + j * gfx_w, (u32)gfx_w * 4);
    cur_x = -100;
}
void gfx_cursor_move(int x, int y) {
    if (cur_x > -50)
        for (int j = 0; j < CUR_H; j++) {
            int py = cur_y + j;
            if (py < 0 || py >= gfx_h) continue;
            for (int i = 0; i < CUR_W; i++) {
                int pxx = cur_x + i;
                if (pxx >= 0 && pxx < gfx_w) fb[py * pitch_px + pxx] = bb[py * gfx_w + pxx];
            }
        }
    cur_x = x; cur_y = y;
    for (int pass = 0; pass < 2; pass++)
        for (int j = 0; arrow[j]; j++)
            for (int i = 0; arrow[j][i]; i++) {
                char c = arrow[j][i];
                if (c == ' ') continue;
                int pxx = x + i + (pass == 0 ? 2 : 0), py = y + j + (pass == 0 ? 2 : 0);
                if (pxx < 0 || py < 0 || pxx >= gfx_w || py >= gfx_h) continue;
                fb[py * pitch_px + pxx] = pass == 0 ? mix(bb[py * gfx_w + pxx], 0, 120) : (c == 'X' ? 0x0B0E14 : 0xFFFFFF);
            }
}
