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
void sys_boot_tool(int tool);   /* CMOS one-shot flag then reboot (GRUB on BIOS reads it) */
extern int boot_is_bios;

/* shell shared by text mode and GUI terminal. Returns 1 when the caller must clear its screen. */
int shell_exec(const char *cmd, void (*out)(const char *));
extern u32 mem_upper_kb;

/* graphics */
int gfx_init(u32 addr, u32 pitch, u32 w, u32 h, u32 bpp);
extern int gfx_w, gfx_h;
void gfx_fill(int x, int y, int w, int h, u32 c);
void gfx_frame(int x, int y, int w, int h, u32 c);
void gfx_char(int x, int y, char ch, u32 fg);
void gfx_text(int x, int y, const char *s, u32 fg);
void gfx_text2(int x, int y, const char *s, u32 fg);   /* 2x size, for titles */
void gfx_dim(void);
void gfx_background(void);
void gfx_cursor(int x, int y);
void gfx_flip(void);

/* input */
enum { EV_KEY = 1, EV_MOUSE = 2 };
typedef struct { int type; char ch; int mx, my, btn; } Event;
void input_init(int w, int h);
int input_poll(Event *e);

/* gui */
void gui_run(void);
#endif
