#!/bin/sh
# Raster icons from favicon.svg (dev tool, run by hand from the repo root; needs headless Chrome + ImageMagick).
# Outputs: favicon-32.png, favicon.ico (16+32), apple-touch-icon.png (180, solid background), icon-192.png, icon-512.png.
set -e
t=$(mktemp -d)
for n in 512 192 180 32 16; do
  printf '<html><body style="margin:0;background:%s"><img src="%s" width="%s" height="%s" style="display:block"></body></html>' \
    "$( [ $n = 180 ] && echo '#07060f' || echo transparent )" "file://$PWD/favicon.svg" $n $n > "$t/i$n.html"
  google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --default-background-color=00000000 \
    --window-size=$n,$n --screenshot="$t/$n.png" "file://$t/i$n.html" >/dev/null 2>&1
done
cp "$t/512.png" icon-512.png; cp "$t/192.png" icon-192.png; cp "$t/180.png" apple-touch-icon.png; cp "$t/32.png" favicon-32.png
convert "$t/16.png" "$t/32.png" favicon.ico
rm -r "$t"
