#!/usr/bin/env python3
"""Writes the DannOS wallpaper (navy gradient with blue and teal glows) as a PNG. Needs python3-pil."""
import sys
from PIL import Image
W, H = 1920, 1080
im = Image.new("RGB", (W, H))
px = im.load()
glows = [(0.18, 0.20, 0.70, (0x2D, 0x6C, 0xDF), 0.58), (0.88, 0.90, 0.60, (0x0F, 0xA3, 0xA3), 0.41), (0.72, 0.04, 0.40, (0x1E, 0x4F, 0xB8), 0.31)]
R = max(W, H)
for y in range(H):
    t = y / H
    base = tuple(int(a + (b - a) * t) for a, b in zip((0x0F, 0x16, 0x26), (0x09, 0x0D, 0x17)))
    for x in range(W):
        c = base
        for gx, gy, gr, col, st in glows:
            d2 = (x - gx * W) ** 2 + (y - gy * H) ** 2
            r2 = (gr * R) ** 2
            if d2 < r2:
                k = (1 - d2 / r2) ** 2 * st
                c = tuple(int(p + (q - p) * k) for p, q in zip(c, col))
        px[x, y] = c
im.save(sys.argv[1])
