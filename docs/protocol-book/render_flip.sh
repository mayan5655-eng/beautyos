#!/bin/bash
# Page pictures of the whole book for the flipbook reader (owner, Dec 2026: "a real book with turning pages").
#   bash docs/protocol-book/render_flip.sh  -> out/flip/p-0001.webp ... (one per page of out/book.pdf)
set -e
cd "$(dirname "$0")"
N=$(python3 -I -c "from pypdf import PdfReader;print(len(PdfReader('out/book.pdf').pages))")
J=$(nproc); STEP=$(( (N + J - 1) / J ))
mkdir -p out/flip/tmp
for ((s=1; s<=N; s+=STEP)); do
  e=$(( s + STEP - 1 )); [ $e -gt $N ] && e=$N
  ( pdftoppm -f $s -l $e -scale-to-y 1400 -scale-to-x -1 -jpeg -jpegopt quality=88 out/book.pdf out/flip/tmp/p ) &
done
wait
python3 -I -c "
import glob,os,re
from PIL import Image
for f in sorted(glob.glob('out/flip/tmp/p-*.jpg')):
    n=int(re.search(r'-(\d+)\.jpg$',f).group(1))
    Image.open(f).save('out/flip/p-%04d.webp'%n,quality=72,method=4); os.remove(f)
"
rmdir out/flip/tmp
echo "flip pages: $(ls out/flip/*.webp | wc -l), $(du -sh out/flip | cut -f1)"
