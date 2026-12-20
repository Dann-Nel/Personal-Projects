#ifndef COMMON_H
#define COMMON_H
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

static inline u8 inb(u16 p) { u8 v; __asm__ volatile("inb %1,%0" : "=a"(v) : "Nd"(p)); return v; }
static inline void outb(u16 p, u8 v) { __asm__ volatile("outb %0,%1" : : "a"(v), "Nd"(p)); }
static inline void outw(u16 p, u16 v) { __asm__ volatile("outw %0,%1" : : "a"(v), "Nd"(p)); }

void *memcpy(void *d, const void *s, u32 n);
void *memset(void *d, int c, u32 n);
u32 slen(const char *s);
int streq(const char *a, const char *b);
int startswith(const char *s, const char *p);
void utoa(u32 v, char *buf);

/* power */
void sys_reboot(void);
void sys_shutdown(void);
void sys_boot_tool(int tool);   /* one-shot handoff then reboot: CMOS flag on BIOS, RAM mailbox on UEFI */
extern int boot_is_bios;

/* shell shared by text mode and GUI terminal. Returns 1 when the caller must clear its screen. */
int shell_exec(const char *cmd, void (*out)(const char *));
extern u32 mem_upper_kb;

/* graphics */
typedef struct { unsigned short adv16; unsigned char w, h; signed char xo, yo; unsigned int off; } Glyph;
typedef struct { const Glyph *g; const unsigned char *d; int asc, lh; } Font;
extern const Font font_sm, font_body, font_label, font_h2, font_h1, font_mono;
#define A_FULL 256
int gfx_init(u32 addr, u32 pitch, u32 w, u32 h, u32 bpp);
extern int gfx_w, gfx_h;
void gfx_background(void);
void gfx_rect(int x, int y, int w, int h, u32 c, int a);
void gfx_rrect(int x, int y, int w, int h, int r, u32 c, int a);
void gfx_rrect_grad(int x, int y, int w, int h, int r, u32 c1, u32 c2, int a);
void gfx_rrect_border(int x, int y, int w, int h, int r, u32 c, int a);
void gfx_shadow(int x, int y, int w, int h, int r, int strength);
int gfx_text_w(const Font *f, const char *s);
int gfx_text(const Font *f, int x, int y, const char *s, u32 c);
void gfx_char(const Font *f, int x, int y, char ch, u32 c);
void gfx_dim(int a);
u32 gfx_mix(u32 d, u32 s, u32 a);
void gfx_flip(void);
void gfx_cursor_move(int x, int y);

/* input */
enum { EV_KEY = 1, EV_MOUSE = 2 };
typedef struct { int type; char ch; int mx, my, btn; } Event;
void input_init(int w, int h);
int input_poll(Event *e);

/* gui */
void gui_run(void);
#endif
