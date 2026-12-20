#!/bin/sh
xset s off -dpms
feh --no-fehbg --bg-fill /usr/share/dannos/wallpaper.png &
tint2 &
exec openbox-session
