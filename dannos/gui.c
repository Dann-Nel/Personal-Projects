#include "common.h"

#define TCOLS 64
#define TROWS 20
#define TITLE_H 24
#define TASK_H 32
#define MAXWIN 8

enum { W_TERM, W_ABOUT, W_INFO, W_HUB };
typedef struct {
    int type, open, x, y, w, h;
    const char *title;
    char tbuf[TROWS][TCOLS + 1];
    int tcx, tcy, llen;
    char line[TCOLS];
} Win;

static Win wins[MAXWIN];
static int order[MAXWIN], norder;
static int mx, my, btn, prev_btn, drag = -1, dgx, dgy, menu_open, dirty = 1;
static Win *tw;
static int confirm = -1;

#define HUB_W 620
#define HUB_H 392
#define HUB_TOP (TITLE_H + 84)
#define CARD_H 84
#define CARD_STEP 92
#define BTN_W 144
#define BTN_H 32
#define DLG_W 520
#define DLG_H 200

static const char *tool_name[] = {"Hiren's BootCD PE", "Clonezilla", "Windows Setup"};
static const char *tool_short[] = {"Hiren's", "Clonezilla", "Windows Setup"};
static const char *tool_l1[] = {"Repair and recover Windows. Includes disk,", "Back up, restore or clone a whole disk.", "Install Windows, or repair an install"};
static const char *tool_l2[] = {"password, backup and network tools.", "Works on the disk, not on files.", "from the setup media."};
static const char *tool_btn[] = {"Open Hiren's", "Open Clonezilla", "Open Setup"};
static const u32 tool_col[] = {0x1F8A4C, 0xC9822B, 0x2D6CDF};
static const char tool_glyph[] = {'H', 'C', 'W'};

#define C_ACCENT 0x2D6CDF
#define C_INACT 0x4A505C
#define C_BODY 0xE6E8EC
#define C_TASK 0x1B1F27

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

/* ---- window management ---- */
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
        int off = (norder % 5) * 28;
        w->x = 120 + off; w->y = 40 + off;
        if (type == W_HUB) { w->title = "Rescue Hub"; w->w = HUB_W; w->h = HUB_H; }
        else if (type == W_TERM) { w->title = "Terminal"; w->w = TCOLS * 8 + 12; w->h = TITLE_H + TROWS * 16 + 12; tw = w; term_out("DannOS 0.3 GUI. Type help.\n"); term_prompt(w); }
        else if (type == W_ABOUT) { w->title = "About DannOS"; w->w = 380; w->h = TITLE_H + 150; }
        else { w->title = "System Info"; w->w = 380; w->h = TITLE_H + 130; }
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

/* ---- drawing ---- */
static void draw_win(int i, int focused) {
    Win *w = &wins[i];
    gfx_fill(w->x + 4, w->y + 4, w->w, w->h, 0x0A0C10);
    gfx_fill(w->x, w->y, w->w, w->h, C_BODY);
    gfx_frame(w->x, w->y, w->w, w->h, 0x20242C);
    gfx_fill(w->x + 1, w->y + 1, w->w - 2, TITLE_H - 1, focused ? C_ACCENT : C_INACT);
    gfx_text(w->x + 8, w->y + 4, w->title, 0xFFFFFF);
    gfx_fill(w->x + w->w - 22, w->y + 3, 18, 18, 0xD0453B);
    gfx_char(w->x + w->w - 17, w->y + 4, 'x', 0xFFFFFF);

    int cx = w->x + 6, cy = w->y + TITLE_H + 4;
    char b[16];
    if (w->type == W_HUB) {
        gfx_text2(w->x + 20, w->y + TITLE_H + 14, "Rescue Hub", 0x1A3F8F);
        gfx_text(w->x + 20, w->y + TITLE_H + 54, "Pick a tool. DannOS restarts your PC into it.", 0x5A6270);
        for (int t = 0; t < 3; t++) {
            int by = w->y + HUB_TOP + t * CARD_STEP;
            gfx_fill(w->x + 16, by, w->w - 32, CARD_H, 0xFFFFFF);
            gfx_frame(w->x + 16, by, w->w - 32, CARD_H, 0xC9CED6);
            gfx_fill(w->x + 30, by + 14, 56, 56, tool_col[t]);
            gfx_char(w->x + 30 + 20, by + 14 + 20, tool_glyph[t], 0xFFFFFF);
            gfx_text(w->x + 102, by + 12, tool_name[t], 0x20242C);
            gfx_text(w->x + 102, by + 36, tool_l1[t], 0x5A6270);
            gfx_text(w->x + 102, by + 54, tool_l2[t], 0x5A6270);
            int bx = w->x + w->w - 16 - 14 - BTN_W, byy = by + (CARD_H - BTN_H) / 2;
            int hot = confirm < 0 && mx >= bx && mx < bx + BTN_W && my >= byy && my < byy + BTN_H;
            gfx_fill(bx, byy, BTN_W, BTN_H, hot ? 0x4F8CFF : C_ACCENT);
            gfx_text(bx + (BTN_W - (int)slen(tool_btn[t]) * 8) / 2, byy + 8, tool_btn[t], 0xFFFFFF);
        }
    } else if (w->type == W_TERM) {
        gfx_fill(w->x + 1, w->y + TITLE_H, w->w - 2, w->h - TITLE_H - 1, 0x101418);
        for (int r = 0; r < TROWS; r++)
            for (int c = 0; c < TCOLS && w->tbuf[r][c]; c++)
                gfx_char(cx + c * 8, cy + r * 16, w->tbuf[r][c], w->tbuf[r][c] == '>' && c == 6 ? 0x4EE06A : 0xD8DCE2);
        if (focused) gfx_fill(cx + w->tcx * 8, cy + w->tcy * 16 + 13, 8, 2, 0x4EE06A);
    } else if (w->type == W_ABOUT) {
        gfx_text(cx + 6, cy + 6, "DannOS 0.3", 0x1A3F8F);
        gfx_text(cx + 6, cy + 34, "32-bit x86 hobby operating system", 0x20242C);
        gfx_text(cx + 6, cy + 54, "Boots on BIOS and UEFI through GRUB", 0x20242C);
        gfx_text(cx + 6, cy + 74, "Framebuffer GUI, PS/2 keyboard+mouse", 0x20242C);
        gfx_text(cx + 6, cy + 94, "Written in C and NASM assembly", 0x20242C);
    } else {
        gfx_text(cx + 6, cy + 6, "Resolution:", 0x20242C);
        utoa((u32)gfx_w, b); gfx_text(cx + 110, cy + 6, b, 0x1A3F8F);
        gfx_text(cx + 110 + slen(b) * 8, cy + 6, "x", 0x1A3F8F);
        utoa((u32)gfx_h, b); gfx_text(cx + 118 + 8 * 4, cy + 6, b, 0x1A3F8F);
        gfx_text(cx + 6, cy + 30, "Memory:", 0x20242C);
        utoa(mem_upper_kb / 1024 + 1, b); gfx_text(cx + 110, cy + 30, b, 0x1A3F8F);
        gfx_text(cx + 110 + slen(b) * 8 + 8, cy + 30, "MB", 0x1A3F8F);
        gfx_text(cx + 6, cy + 54, "Video:", 0x20242C);
        gfx_text(cx + 110, cy + 54, "32 bpp linear framebuffer", 0x1A3F8F);
        gfx_text(cx + 6, cy + 78, "Input:", 0x20242C);
        gfx_text(cx + 110, cy + 78, "PS/2 keyboard and mouse", 0x1A3F8F);
    }
}

static int cmos(u8 r) { outb(0x70, r); return inb(0x71); }
static void clock_str(char *o) {
    int h = cmos(4), m = cmos(2);
    if (!(cmos(0xB) & 4)) { h = (h & 15) + (h >> 4) * 10; m = (m & 15) + (m >> 4) * 10; }
    o[0] = '0' + h / 10; o[1] = '0' + h % 10; o[2] = ':'; o[3] = '0' + m / 10; o[4] = '0' + m % 10; o[5] = 0;
}

static const char *menu_items[] = {"Rescue Hub", "Terminal", "About DannOS", "System Info", "Restart", "Shut down"};
#define NMENU 6
#define MENU_W 190
#define MENU_IH 30
static int menu_y(void) { return gfx_h - TASK_H - NMENU * MENU_IH - 4; }

static const char *icon_label[] = {"Rescue Hub", "Terminal", "About", "Info"};
static const char icon_glyph[] = {'R', '>', 'i', 'S'};
static const u32 icon_col[] = {0xC9822B, 0x1F8A4C, 0x2D6CDF, 0x5A6270};

static void render(void) {
    gfx_background();
    for (int i = 0; i < 4; i++) {
        int x = 28, y = 28 + i * 86;
        gfx_fill(x, y, 48, 48, icon_col[i]);
        gfx_frame(x, y, 48, 48, 0xFFFFFF);
        gfx_char(x + 20, y + 16, icon_glyph[i], 0xFFFFFF);
        gfx_text(x + 24 - (int)slen(icon_label[i]) * 4, y + 54, icon_label[i], 0xFFFFFF);
    }
    for (int k = 0; k < norder; k++) draw_win(order[k], k == norder - 1);

    int ty = gfx_h - TASK_H;
    gfx_fill(0, ty, gfx_w, TASK_H, C_TASK);
    gfx_fill(0, ty, gfx_w, 1, 0x3A4150);
    gfx_fill(4, ty + 4, 84, 24, menu_open ? 0x4F8CFF : C_ACCENT);
    gfx_text(16, ty + 8, "DannOS", 0xFFFFFF);
    int bx = 96;
    for (int k = 0; k < norder; k++) {
        Win *w = &wins[order[k]];
        gfx_fill(bx, ty + 4, 130, 24, k == norder - 1 ? 0x3A4150 : 0x2A2F3A);
        gfx_text(bx + 8, ty + 8, w->title, 0xFFFFFF);
        bx += 134;
    }
    char t[8]; clock_str(t);
    gfx_text(gfx_w - 56, ty + 8, t, 0xFFFFFF);

    if (menu_open) {
        int y0 = menu_y();
        gfx_fill(4, y0, MENU_W, NMENU * MENU_IH, 0x242934);
        gfx_frame(4, y0, MENU_W, NMENU * MENU_IH, 0x3A4150);
        for (int i = 0; i < NMENU; i++) {
            int iy = y0 + i * MENU_IH;
            if (mx >= 4 && mx < 4 + MENU_W && my >= iy && my < iy + MENU_IH) gfx_fill(5, iy, MENU_W - 2, MENU_IH, C_ACCENT);
            gfx_text(18, iy + 7, menu_items[i], 0xFFFFFF);
        }
    }
    if (confirm >= 0) {
        gfx_dim();
        int dx = (gfx_w - DLG_W) / 2, dy = (gfx_h - DLG_H) / 2;
        gfx_fill(dx, dy, DLG_W, DLG_H, C_BODY);
        gfx_frame(dx, dy, DLG_W, DLG_H, 0x20242C);
        char title[40]; int n = 0;
        const char *a = "Restart into ", *b = tool_short[confirm];
        while (*a) title[n++] = *a++;
        while (*b) title[n++] = *b++;
        title[n++] = '?'; title[n] = 0;
        gfx_text2(dx + 24, dy + 22, title, 0x1A3F8F);
        if (boot_is_bios) gfx_text(dx + 24, dy + 74, "DannOS closes and your PC restarts into the tool.", 0x20242C);
        else {
            gfx_text(dx + 24, dy + 74, "DannOS closes and your PC restarts. Choose it in the", 0x20242C);
            gfx_text(dx + 24, dy + 92, "boot menu.", 0x20242C);
        }
        gfx_text(dx + 24, dy + 116, "Disk tools can erase data. Check the target drive first.", 0x5A6270);
        int by = dy + DLG_H - 60;
        int h1 = mx >= dx + 24 && mx < dx + 224 && my >= by && my < by + 36;
        int h2 = mx >= dx + DLG_W - 224 && mx < dx + DLG_W - 24 && my >= by && my < by + 36;
        gfx_fill(dx + 24, by, 200, 36, h1 ? 0x4F8CFF : C_ACCENT);
        gfx_text(dx + 24 + (200 - 11 * 8) / 2, by + 10, "Restart now", 0xFFFFFF);
        gfx_fill(dx + DLG_W - 224, by, 200, 36, h2 ? 0xD5D9E0 : 0xE6E8EC);
        gfx_frame(dx + DLG_W - 224, by, 200, 36, 0x5A6270);
        gfx_text(dx + DLG_W - 224 + (200 - 14 * 8) / 2, by + 10, "Stay in DannOS", 0x20242C);
    }
    gfx_cursor(mx, my);
    gfx_flip();
}

/* ---- input handling ---- */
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
        int dx = (gfx_w - DLG_W) / 2, dy = (gfx_h - DLG_H) / 2, by = dy + DLG_H - 60;
        if (my >= by && my < by + 36) {
            if (mx >= dx + 24 && mx < dx + 224) sys_boot_tool(confirm);
            if (mx >= dx + DLG_W - 224 && mx < dx + DLG_W - 24) confirm = -1;
        }
        return;
    }
    if (menu_open) {
        menu_open = 0;
        int y0 = menu_y();
        if (mx >= 4 && mx < 4 + MENU_W && my >= y0 && my < y0 + NMENU * MENU_IH) { launch((my - y0) / MENU_IH); return; }
        if (mx < 88 && my >= ty) return;
    }
    if (my >= ty) {
        if (mx >= 4 && mx < 88) { menu_open = 1; return; }
        int bx = 96;
        for (int k = 0; k < norder; k++, bx += 134)
            if (mx >= bx && mx < bx + 130) { raise_win(order[k]); return; }
        return;
    }
    for (int k = norder - 1; k >= 0; k--) {
        Win *w = &wins[order[k]];
        if (mx < w->x || mx >= w->x + w->w || my < w->y || my >= w->y + w->h) continue;
        int idx = order[k];
        raise_win(idx);
        if (w->type == W_HUB && my >= w->y + HUB_TOP) {
            for (int t = 0; t < 3; t++) {
                int by = w->y + HUB_TOP + t * CARD_STEP + (CARD_H - BTN_H) / 2;
                int bx = w->x + w->w - 16 - 14 - BTN_W;
                if (mx >= bx && mx < bx + BTN_W && my >= by && my < by + BTN_H) confirm = t;
            }
            return;
        }
        if (my < w->y + TITLE_H) {
            if (mx >= w->x + w->w - 22 && mx < w->x + w->w - 4) close_win(idx);
            else { drag = idx; dgx = mx - w->x; dgy = my - w->y; }
        }
        return;
    }
    for (int i = 0; i < 4; i++) {
        int x = 28, y = 28 + i * 86;
        if (mx >= x - 8 && mx < x + 56 && my >= y && my < y + 72) { launch(i); return; }
    }
}

void gui_run(void) {
    gfx_flip();
    open_win(W_HUB);
    char last_min = -1;
    Event e;
    for (;;) {
        int got = 0;
        while (input_poll(&e)) {
            got = 1;
            if (e.type == EV_MOUSE) {
                mx = e.mx; my = e.my; prev_btn = btn; btn = e.btn;
                if (drag >= 0) {
                    if (btn & 1) {
                        Win *w = &wins[drag];
                        w->x = mx - dgx; w->y = my - dgy;
                        if (w->y < 0) w->y = 0;
                        if (w->y > gfx_h - TASK_H - TITLE_H) w->y = gfx_h - TASK_H - TITLE_H;
                    } else drag = -1;
                } else if ((btn & 1) && !(prev_btn & 1)) click();
            } else if (e.type == EV_KEY) {
                if (e.ch == 27) { menu_open = 0; confirm = -1; }
                else if (norder && wins[order[norder - 1]].type == W_TERM) term_key(&wins[order[norder - 1]], e.ch);
            }
        }
        char t[8]; clock_str(t);
        if (t[4] != last_min) { last_min = t[4]; got = 1; }
        if (got || dirty) { render(); dirty = 0; }
        else __asm__ volatile("pause");
    }
}
