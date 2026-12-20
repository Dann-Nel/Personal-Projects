#include "common.h"

#define TITLE_H 44
#define TASK_H 56
#define MAXWIN 8
#define TCOLS 64
#define TROWS 20
#define COLW 9
#define ROWH 20

#define C_WIN 0x191D26
#define C_TITLE 0x202530
#define C_CARD 0x252B36
#define C_CARD_HI 0x2C3340
#define C_LINE 0x363E4C
#define C_TEXT 0xEEF1F5
#define C_MUTED 0xA0AABB
#define C_ACC 0x4F8CFF
#define C_ACC2 0x2F6FEA
#define C_TERM 0x11141A

enum { W_TERM, W_ABOUT, W_INFO, W_HUB };
enum { IC_HUB, IC_TERM, IC_ABOUT, IC_INFO, IC_HIREN, IC_CLONE, IC_WIN };

typedef struct {
    int type, open, x, y, w, h;
    const char *title;
    char tbuf[TROWS][TCOLS + 1];
    int tcx, tcy, llen;
    char line[TCOLS];
} Win;

static Win wins[MAXWIN];
static int order[MAXWIN], norder;
static int mx, my, btn, prev_btn, drag = -1, dgx, dgy, menu_open, confirm = -1, hover, dirty = 1;
static Win *tw;

/* ---- tools shown in the Rescue Hub ---- */
static const char *tool_name[] = {"Hiren's BootCD PE", "Clonezilla", "Windows Setup"};
static const char *tool_short[] = {"Hiren's", "Clonezilla", "Windows Setup"};
static const char *tool_l1[] = {"Repair and recover Windows. Includes disk,", "Back up, restore or clone a whole disk.", "Install Windows, or repair an install"};
static const char *tool_l2[] = {"password, backup and network tools.", "Works on the disk, not on files.", "from the setup media."};
static const char *tool_btn[] = {"Open Hiren's", "Open Clonezilla", "Open Setup"};
static const int tool_icon[] = {IC_HIREN, IC_CLONE, IC_WIN};

static const u32 ic_c1[] = {0x2DD4BF, 0x6B7686, 0x8A94A6, 0x3FB6D8, 0x34D399, 0xFFB347, 0x6BAEFF};
static const u32 ic_c2[] = {0x0E8F9E, 0x3A424F, 0x566072, 0x1D7FB0, 0x0E9F6E, 0xF0832A, 0x2F6FEA};

#define HUB_W 680
#define HUB_H 494
#define HUB_TOP (TITLE_H + 110)
#define CARD_H 96
#define CARD_STEP 108
#define BTN_W 148
#define BTN_H 40
#define DLG_W 560
#define DLG_H 270
#define MENU_W 264
#define MENU_IH 44
#define NMENU 6
#define MENU_H (24 + NMENU * MENU_IH + 10)
static const char *menu_items[] = {"Rescue Hub", "Terminal", "About DannOS", "System Info", "Restart", "Shut down"};
static const int menu_icon[] = {IC_HUB, IC_TERM, IC_ABOUT, IC_INFO, -1, -1};
static const char *icon_label[] = {"Rescue Hub", "Terminal", "About", "Info"};
static const int icon_kind[] = {IC_HUB, IC_TERM, IC_ABOUT, IC_INFO};

#define H(k, i) (((k) << 8) | (i))
static int in(int x, int y, int w, int h) { return mx >= x && mx < x + w && my >= y && my < y + h; }

/* geometry shared by drawing, hover and click */
static void hub_btn(const Win *w, int t, int *x, int *y) {
    *x = w->x + w->w - 28 - 20 - BTN_W;
    *y = w->y + HUB_TOP + t * CARD_STEP + (CARD_H - BTN_H) / 2;
}
static void dlg_rect(int *dx, int *dy) { *dx = (gfx_w - DLG_W) / 2; *dy = (gfx_h - DLG_H) / 2; }
static void dlg_btn(int which, int *x, int *y, int *w) {
    int dx, dy; dlg_rect(&dx, &dy);
    *w = (DLG_W - 56 - 12) / 2;
    *x = dx + 28 + which * (*w + 12);
    *y = dy + DLG_H - 28 - 44;
}
static void menu_item(int i, int *x, int *y) {
    *x = 20;
    *y = gfx_h - TASK_H - 8 - MENU_H + 12 + i * MENU_IH + (i >= 4 ? 10 : 0);
}
static void icon_pos(int i, int *x, int *y) { *x = 36; *y = 36 + i * 108; }
static void task_btn(int k, int *x, int *y) { *x = 144 + k * 176; *y = gfx_h - TASK_H + 10; }

/* ---- terminal ---- */
static void term_scroll(Win *w) {
    for (int r = 1; r < TROWS; r++) memcpy(w->tbuf[r - 1], w->tbuf[r], TCOLS + 1);
    memset(w->tbuf[TROWS - 1], 0, TCOLS + 1);
    w->tcy = TROWS - 1;
}
static void term_putc(Win *w, char c) {
    if (c == '\n') { w->tcx = 0; w->tcy++; }
    else { w->tbuf[w->tcy][w->tcx++] = c; if (w->tcx >= TCOLS) { w->tcx = 0; w->tcy++; } }
    if (w->tcy >= TROWS) term_scroll(w);
}
static void term_out(const char *s) { while (*s) term_putc(tw, *s++); }
static void term_prompt(Win *w) { tw = w; term_out("dannos> "); w->llen = 0; }
static void term_key(Win *w, char c) {
    tw = w;
    if (c == '\n') {
        term_putc(w, '\n');
        w->line[w->llen] = 0;
        if (shell_exec(w->line, term_out)) { memset(w->tbuf, 0, sizeof w->tbuf); w->tcx = w->tcy = 0; }
        term_prompt(w);
    } else if (c == '\b') {
        if (w->llen > 0 && w->tcx > 0) { w->llen--; w->tcx--; w->tbuf[w->tcy][w->tcx] = 0; }
    } else if (c >= 32 && c < 127 && w->llen < TCOLS - 10) {
        w->line[w->llen++] = c;
        term_putc(w, c);
    }
}

/* ---- windows ---- */
static void raise_win(int i) {
    int p = -1;
    for (int k = 0; k < norder; k++) if (order[k] == i) p = k;
    if (p < 0) return;
    for (int k = p; k < norder - 1; k++) order[k] = order[k + 1];
    order[norder - 1] = i;
}
static void open_win(int type) {
    for (int i = 0; i < MAXWIN; i++)
        if (wins[i].open && wins[i].type == type && type != W_TERM) { raise_win(i); return; }
    for (int i = 0; i < MAXWIN; i++) {
        if (wins[i].open) continue;
        Win *w = &wins[i];
        memset(w, 0, sizeof *w);
        w->open = 1; w->type = type;
        int off = (norder % 5) * 32;
        w->x = (gfx_w - HUB_W) / 2 + 40 + off; w->y = 36 + off;
        if (type == W_HUB) { w->title = "Rescue Hub"; w->w = HUB_W; w->h = HUB_H; w->x = (gfx_w - HUB_W) / 2 + 50; }
        else if (type == W_TERM) {
            w->title = "Terminal"; w->w = TCOLS * COLW + 40; w->h = TITLE_H + TROWS * ROWH + 36;
            tw = w; term_out("DannOS 0.4. Type help.\n"); term_prompt(w);
        }
        else if (type == W_ABOUT) { w->title = "About DannOS"; w->w = 480; w->h = TITLE_H + 250; }
        else { w->title = "System Info"; w->w = 480; w->h = TITLE_H + 230; }
        order[norder++] = i;
        return;
    }
}
static void close_win(int i) {
    wins[i].open = 0;
    int k = 0;
    for (int j = 0; j < norder; j++) if (order[j] != i) order[k++] = order[j];
    norder = k;
}

/* ---- drawing helpers ---- */
static void ring(int x, int y, int w, int h, int r, u32 c, int a) {
    gfx_rrect_border(x, y, w, h, r, c, a);
    gfx_rrect_border(x + 1, y + 1, w - 2, h - 2, r > 0 ? r - 1 : 0, c, a);
}
static void cross(int cx, int cy, int s, u32 c) {
    for (int t = -s; t <= s; t++) { gfx_rect(cx + t, cy + t, 2, 2, c, 256); gfx_rect(cx + t, cy - t, 2, 2, c, 256); }
}
static void draw_icon(int kind, int x, int y, int s) {
    gfx_rrect_grad(x, y, s, s, s / 4, ic_c1[kind], ic_c2[kind], 256);
    gfx_rrect_border(x, y, s, s, s / 4, 0xFFFFFF, 46);
    u32 w = 0xFFFFFF; int p = s / 100 ? s / 100 : 1; (void)p;
#define U(n) (s * (n) / 100)
    int th = s >= 40 ? 3 : 2;
    switch (kind) {
    case IC_HUB: {
        int cs = U(24), gp = U(8), st = (s - (2 * cs + gp)) / 2;
        for (int i = 0; i < 4; i++) gfx_rrect(x + st + (i % 2) * (cs + gp), y + st + (i / 2) * (cs + gp), cs, cs, cs / 4, w, 245);
        break; }
    case IC_TERM:
        for (int t = 0; t < U(18); t++) { gfx_rect(x + U(30) + t, y + U(30) + t, th, th, w, 256); gfx_rect(x + U(30) + t, y + U(70) - t - th, th, th, w, 256); }
        gfx_rrect(x + U(54), y + U(66), U(20), th, 1, w, 256);
        break;
    case IC_ABOUT:
        ring(x + U(22), y + U(22), U(56), U(56), U(28), w, 256);
        gfx_rrect(x + U(47), y + U(32), U(6), U(6), U(3), w, 256);
        gfx_rrect(x + U(47), y + U(44), U(6), U(24), U(3), w, 256);
        break;
    case IC_INFO:
        gfx_rrect(x + U(24), y + U(50), U(14), U(26), U(4), w, 256);
        gfx_rrect(x + U(43), y + U(30), U(14), U(46), U(4), w, 256);
        gfx_rrect(x + U(62), y + U(40), U(14), U(36), U(4), w, 256);
        break;
    case IC_HIREN:
        gfx_rrect(x + U(22), y + U(41), U(56), U(18), U(5), w, 256);
        gfx_rrect(x + U(41), y + U(22), U(18), U(56), U(5), w, 256);
        break;
    case IC_CLONE:
        ring(x + U(20), y + U(20), U(40), U(40), U(9), w, 190);
        gfx_rrect(x + U(38), y + U(38), U(42), U(42), U(9), w, 256);
        break;
    case IC_WIN:
        ring(x + U(20), y + U(24), U(60), U(42), U(7), w, 256);
        gfx_rrect(x + U(42), y + U(68), U(16), U(5), 2, w, 256);
        gfx_rrect(x + U(32), y + U(75), U(36), U(5), 2, w, 256);
        break;
    }
#undef U
}
static void button(int x, int y, int w, int h, const char *label, int hot, int primary) {
    if (primary) {
        gfx_rrect_grad(x, y, w, h, 12, hot ? 0x7AA8FF : C_ACC, hot ? C_ACC : C_ACC2, 256);
        gfx_rrect_border(x, y, w, h, 12, 0xFFFFFF, 40);
        gfx_text(&font_label, x + (w - gfx_text_w(&font_label, label)) / 2, y + (h - font_label.lh) / 2, label, 0xFFFFFF);
    } else {
        gfx_rrect(x, y, w, h, 12, hot ? C_CARD_HI : C_CARD, 256);
        gfx_rrect_border(x, y, w, h, 12, C_LINE, 256);
        gfx_text(&font_label, x + (w - gfx_text_w(&font_label, label)) / 2, y + (h - font_label.lh) / 2, label, C_TEXT);
    }
}

static void draw_win(int i, int focused) {
    Win *w = &wins[i];
    gfx_shadow(w->x, w->y, w->w, w->h, 16, focused ? 10 : 6);
    gfx_rrect(w->x, w->y, w->w, w->h, 16, C_WIN, 256);
    gfx_rrect(w->x, w->y, w->w, TITLE_H, 16, C_TITLE, 256);
    gfx_rect(w->x, w->y + TITLE_H - 16, w->w, 16, C_TITLE, 256);
    gfx_rect(w->x, w->y + TITLE_H, w->w, 1, C_LINE, 256);
    gfx_rrect_border(w->x, w->y, w->w, w->h, 16, focused ? 0x4A5466 : C_LINE, 256);
    gfx_text(&font_label, w->x + 20, w->y + (TITLE_H - font_label.lh) / 2, w->title, focused ? C_TEXT : C_MUTED);
    int hotc = hover == H(5, i);
    gfx_rrect(w->x + w->w - 40, w->y + 8, 28, 28, 8, hotc ? 0xE5534B : C_TITLE, 256);
    cross(w->x + w->w - 26, w->y + 22, 5, hotc ? 0xFFFFFF : C_MUTED);

    int cx = w->x + 28, cy = w->y + TITLE_H;
    char b[16];
    if (w->type == W_HUB) {
        gfx_text(&font_h1, cx, cy + 20, "Rescue Hub", C_TEXT);
        gfx_text(&font_body, cx, cy + 68, "Pick a tool. DannOS restarts your PC into it.", C_MUTED);
        for (int t = 0; t < 3; t++) {
            int by = w->y + HUB_TOP + t * CARD_STEP, bx, byy;
            hub_btn(w, t, &bx, &byy);
            int hot = hover == H(6, t);
            gfx_rrect(cx, by, w->w - 56, CARD_H, 16, hot ? C_CARD_HI : C_CARD, 256);
            gfx_rrect_border(cx, by, w->w - 56, CARD_H, 16, hot ? 0x4A5466 : C_LINE, 256);
            draw_icon(tool_icon[t], cx + 20, by + 20, 56);
            gfx_text(&font_label, cx + 96, by + 14, tool_name[t], C_TEXT);
            gfx_text(&font_sm, cx + 96, by + 40, tool_l1[t], C_MUTED);
            gfx_text(&font_sm, cx + 96, by + 60, tool_l2[t], C_MUTED);
            button(bx, byy, BTN_W, BTN_H, tool_btn[t], hot, 1);
        }
    } else if (w->type == W_TERM) {
        gfx_rrect(w->x + 12, cy + 8, w->w - 24, w->h - TITLE_H - 20, 10, C_TERM, 256);
        int tx = w->x + 24, ty = cy + 18;
        for (int r = 0; r < TROWS; r++) {
            int prompt = startswith(w->tbuf[r], "dannos>");
            for (int c = 0; c < TCOLS && w->tbuf[r][c]; c++)
                gfx_char(&font_mono, tx + c * COLW, ty + r * ROWH, w->tbuf[r][c], prompt && c < 7 ? 0x4ADE80 : 0xD8DCE2);
        }
        if (focused) gfx_rrect(tx + w->tcx * COLW, ty + w->tcy * ROWH + 2, COLW - 1, ROWH - 4, 2, 0x4ADE80, 200);
    } else if (w->type == W_ABOUT) {
        draw_icon(IC_HUB, cx, cy + 22, 64);
        gfx_text(&font_h1, cx + 88, cy + 20, "DannOS", C_TEXT);
        gfx_text(&font_sm, cx + 88, cy + 62, "Version 0.4", C_MUTED);
        static const char *l[] = {"Boots on BIOS and UEFI through GRUB", "Framebuffer desktop with PS/2 keyboard and mouse", "Launches Hiren's, Clonezilla and Windows Setup"};
        for (int k = 0; k < 3; k++) {
            gfx_rrect(cx, cy + 112 + k * 30 + 6, 8, 8, 4, C_ACC, 256);
            gfx_text(&font_body, cx + 22, cy + 112 + k * 30, l[k], C_TEXT);
        }
        gfx_text(&font_sm, cx, cy + 212, "Fonts: Inter and DejaVu Sans Mono (SIL Open Font License)", C_MUTED);
    } else {
        static const char *lab[] = {"Resolution", "Memory", "Firmware", "Input"};
        char res[24], mem[16], *q = res;
        utoa((u32)gfx_w, b); for (char *s = b; *s;) *q++ = *s++;
        *q++ = ' '; *q++ = 'x'; *q++ = ' ';
        utoa((u32)gfx_h, b); for (char *s = b; *s;) *q++ = *s++;
        *q = 0;
        utoa(mem_upper_kb / 1024 + 1, mem); { char *e = mem; while (*e) e++; *e++ = ' '; *e++ = 'M'; *e++ = 'B'; *e = 0; }
        const char *val[] = {res, mem, boot_is_bios ? "BIOS" : "UEFI", "PS/2 keyboard and mouse"};
        gfx_text(&font_h2, cx, cy + 22, "System Info", C_TEXT);
        for (int k = 0; k < 4; k++) {
            int ry = cy + 72 + k * 36;
            gfx_rect(cx, ry - 8, w->w - 56, 1, C_LINE, 256);
            gfx_text(&font_body, cx, ry, lab[k], C_MUTED);
            gfx_text(&font_label, cx + 150, ry, val[k], C_TEXT);
        }
    }
}

static int cmos(u8 r) { outb(0x70, r); return inb(0x71); }
static void clock_str(char *o) {
    int h = cmos(4), m = cmos(2);
    if (!(cmos(0xB) & 4)) { h = (h & 15) + (h >> 4) * 10; m = (m & 15) + (m >> 4) * 10; }
    o[0] = '0' + h / 10; o[1] = '0' + h % 10; o[2] = ':'; o[3] = '0' + m / 10; o[4] = '0' + m % 10; o[5] = 0;
}

static void render(void) {
    gfx_background();
    for (int i = 0; i < 4; i++) {
        int x, y; icon_pos(i, &x, &y);
        if (hover == H(4, i)) gfx_rrect(x - 14, y - 8, 88, 100, 16, 0xFFFFFF, 30);
        gfx_shadow(x, y, 60, 60, 15, 3);
        draw_icon(icon_kind[i], x, y, 60);
        int tw_ = gfx_text_w(&font_sm, icon_label[i]);
        gfx_text(&font_sm, x + 30 - tw_ / 2 + 1, y + 70 + 1, icon_label[i], 0x000000);
        gfx_text(&font_sm, x + 30 - tw_ / 2, y + 70, icon_label[i], 0xFFFFFF);
    }
    for (int k = 0; k < norder; k++) draw_win(order[k], k == norder - 1);

    int ty = gfx_h - TASK_H;
    gfx_rect(0, ty, gfx_w, TASK_H, 0x070A11, 200);
    gfx_rect(0, ty, gfx_w, 1, 0xFFFFFF, 26);
    int hs = hover == H(1, 0) || menu_open;
    gfx_rrect_grad(12, ty + 10, 112, 36, 12, hs ? 0x7AA8FF : C_ACC, hs ? C_ACC : C_ACC2, 256);
    for (int i = 0; i < 4; i++) gfx_rrect(26 + (i % 2) * 10, ty + 19 + (i / 2) * 10, 8, 8, 2, 0xFFFFFF, 240);
    gfx_text(&font_label, 52, ty + 10 + (36 - font_label.lh) / 2, "DannOS", 0xFFFFFF);
    for (int k = 0; k < norder; k++) {
        int bx, by; task_btn(k, &bx, &by);
        Win *w = &wins[order[k]];
        int act = k == norder - 1;
        gfx_rrect(bx, by, 168, 36, 10, 0xFFFFFF, act ? 30 : (hover == H(2, k) ? 22 : 10));
        gfx_text(&font_sm, bx + 16, by + (36 - font_sm.lh) / 2, w->title, act ? C_TEXT : C_MUTED);
        if (act) gfx_rrect(bx + 60, by + 33, 48, 3, 1, C_ACC, 256);
    }
    char t[8]; clock_str(t);
    gfx_text(&font_label, gfx_w - 20 - gfx_text_w(&font_label, t), ty + (TASK_H - font_label.lh) / 2, t, C_TEXT);

    if (menu_open) {
        int y0 = ty - 8 - MENU_H;
        gfx_shadow(12, y0, MENU_W + 16, MENU_H, 18, 9);
        gfx_rrect(12, y0, MENU_W + 16, MENU_H, 18, C_CARD, 256);
        gfx_rrect_border(12, y0, MENU_W + 16, MENU_H, 18, C_LINE, 256);
        for (int i = 0; i < NMENU; i++) {
            int ix, iy; menu_item(i, &ix, &iy);
            if (hover == H(3, i)) gfx_rrect(ix - 4, iy, MENU_W - 8, MENU_IH - 4, 12, C_ACC, 90);
            int tx = ix + 8;
            if (menu_icon[i] >= 0) { draw_icon(menu_icon[i], ix + 4, iy + 5, 30); tx = ix + 46; }
            gfx_text(&font_body, tx, iy + (MENU_IH - 4 - font_body.lh) / 2, menu_items[i], C_TEXT);
        }
        gfx_rect(32, y0 + 12 + 4 * MENU_IH + 3, MENU_W - 24, 1, C_LINE, 256);
    }

    if (confirm >= 0) {
        gfx_dim(150);
        int dx, dy; dlg_rect(&dx, &dy);
        gfx_shadow(dx, dy, DLG_W, DLG_H, 20, 12);
        gfx_rrect(dx, dy, DLG_W, DLG_H, 20, C_WIN, 256);
        gfx_rrect_border(dx, dy, DLG_W, DLG_H, 20, 0x4A5466, 256);
        char title[48]; int n = 0;
        const char *a = "Restart into ", *b = tool_short[confirm];
        while (*a) title[n++] = *a++;
        while (*b) title[n++] = *b++;
        title[n++] = '?'; title[n] = 0;
        gfx_text(&font_h2, dx + 28, dy + 28, title, C_TEXT);
        gfx_text(&font_body, dx + 28, dy + 76, "DannOS closes and your PC restarts into the tool.", C_TEXT);
        int yy = dy + 104;
        if (!boot_is_bios) { gfx_text(&font_sm, dx + 28, yy, "If the boot menu opens instead, choose the tool there.", C_MUTED); yy += 24; }
        gfx_rrect(dx + 28, yy + 8, 4, 4, 2, 0xF2A33A, 256);
        gfx_text(&font_sm, dx + 40, yy, "Disk tools can erase data. Check the target drive first.", C_MUTED);
        int bx, by, bw;
        dlg_btn(0, &bx, &by, &bw); button(bx, by, bw, 44, "Restart now", hover == H(7, 1), 1);
        dlg_btn(1, &bx, &by, &bw); button(bx, by, bw, 44, "Stay in DannOS", hover == H(7, 2), 0);
    }
    gfx_flip();
    gfx_cursor_move(mx, my);
}

/* ---- hit testing ---- */
static int compute_hover(void) {
    int ty = gfx_h - TASK_H;
    if (confirm >= 0) {
        int bx, by, bw;
        dlg_btn(0, &bx, &by, &bw); if (in(bx, by, bw, 44)) return H(7, 1);
        dlg_btn(1, &bx, &by, &bw); if (in(bx, by, bw, 44)) return H(7, 2);
        return 0;
    }
    if (menu_open)
        for (int i = 0; i < NMENU; i++) { int ix, iy; menu_item(i, &ix, &iy); if (in(ix - 4, iy, MENU_W - 8, MENU_IH - 4)) return H(3, i); }
    if (my >= ty) {
        if (in(12, ty + 10, 112, 36)) return H(1, 0);
        for (int k = 0; k < norder; k++) { int bx, by; task_btn(k, &bx, &by); if (in(bx, by, 168, 36)) return H(2, k); }
        return 0;
    }
    for (int k = norder - 1; k >= 0; k--) {
        Win *w = &wins[order[k]];
        if (!in(w->x, w->y, w->w, w->h)) continue;
        if (in(w->x + w->w - 40, w->y + 8, 28, 28)) return H(5, order[k]);
        if (w->type == W_HUB && k == norder - 1)
            for (int t = 0; t < 3; t++) { int bx, by; hub_btn(w, t, &bx, &by); if (in(bx, by, BTN_W, BTN_H)) return H(6, t); }
        return 0;
    }
    for (int i = 0; i < 4; i++) { int x, y; icon_pos(i, &x, &y); if (in(x - 14, y - 8, 88, 100)) return H(4, i); }
    return 0;
}

static void launch(int item) {
    if (item == 0) open_win(W_HUB);
    else if (item == 1) open_win(W_TERM);
    else if (item == 2) open_win(W_ABOUT);
    else if (item == 3) open_win(W_INFO);
    else if (item == 4) sys_reboot();
    else sys_shutdown();
}

static void click(void) {
    int ty = gfx_h - TASK_H;
    if (confirm >= 0) {
        int bx, by, bw;
        dlg_btn(0, &bx, &by, &bw); if (in(bx, by, bw, 44)) sys_boot_tool(confirm);
        dlg_btn(1, &bx, &by, &bw); if (in(bx, by, bw, 44)) confirm = -1;
        return;
    }
    if (menu_open) {
        menu_open = 0;
        for (int i = 0; i < NMENU; i++) { int ix, iy; menu_item(i, &ix, &iy); if (in(ix - 4, iy, MENU_W - 8, MENU_IH - 4)) { launch(i); return; } }
        if (in(12, ty + 10, 112, 36)) return;
    }
    if (my >= ty) {
        if (in(12, ty + 10, 112, 36)) { menu_open = 1; return; }
        for (int k = 0; k < norder; k++) { int bx, by; task_btn(k, &bx, &by); if (in(bx, by, 168, 36)) { raise_win(order[k]); return; } }
        return;
    }
    for (int k = norder - 1; k >= 0; k--) {
        Win *w = &wins[order[k]];
        if (!in(w->x, w->y, w->w, w->h)) continue;
        int idx = order[k];
        raise_win(idx);
        if (in(w->x + w->w - 40, w->y + 8, 28, 28)) { close_win(idx); return; }
        if (w->type == W_HUB) {
            for (int t = 0; t < 3; t++) { int bx, by; hub_btn(w, t, &bx, &by); if (in(bx, by, BTN_W, BTN_H)) confirm = t; }
            if (my >= w->y + TITLE_H) return;
        }
        if (my < w->y + TITLE_H) { drag = idx; dgx = mx - w->x; dgy = my - w->y; }
        return;
    }
    for (int i = 0; i < 4; i++) { int x, y; icon_pos(i, &x, &y); if (in(x - 14, y - 8, 88, 100)) { launch(i); return; } }
}

void gui_run(void) {
    mx = gfx_w / 2; my = gfx_h / 2;
    open_win(W_HUB);
    char last_min = -1;
    Event e;
    for (;;) {
        int moved = 0;
        while (input_poll(&e)) {
            if (e.type == EV_MOUSE) {
                moved = 1;
                mx = e.mx; my = e.my; prev_btn = btn; btn = e.btn;
                if (drag >= 0) {
                    if (btn & 1) {
                        Win *w = &wins[drag];
                        w->x = mx - dgx; w->y = my - dgy;
                        if (w->y < 0) w->y = 0;
                        if (w->y > gfx_h - TASK_H - TITLE_H) w->y = gfx_h - TASK_H - TITLE_H;
                        dirty = 1;
                    } else drag = -1;
                } else if ((btn & 1) && !(prev_btn & 1)) { click(); dirty = 1; }
            } else if (e.type == EV_KEY) {
                dirty = 1;
                if (e.ch == 27) { menu_open = 0; confirm = -1; }
                else if (confirm < 0 && norder && wins[order[norder - 1]].type == W_TERM) term_key(&wins[order[norder - 1]], e.ch);
            }
        }
        char t[8]; clock_str(t);
        if (t[4] != last_min) { last_min = t[4]; dirty = 1; }
        int h = compute_hover();
        if (h != hover) { hover = h; dirty = 1; }
        if (dirty) { render(); dirty = 0; }
        else if (moved) gfx_cursor_move(mx, my);
        else __asm__ volatile("pause");
    }
}
