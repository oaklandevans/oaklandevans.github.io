#!/usr/bin/env bash
# Builds Eagle Canyon's terrain textures (public/eagle/textures/*.ktx2) from Poly Haven 2K JPG maps.
#
# Usage: scripts/eagle-textures.sh <folder>
#
# <folder> holds {material}_{color,normal,arm}.jpg for each material below, downloaded from Poly Haven
# (all CC0; see public/eagle/CREDITS.md). Use the 2K JPG "Diffuse", "nor_gl" and "arm" maps:
#   rock        https://polyhaven.com/a/rock_face_03
#   grass       https://polyhaven.com/a/sparse_grass
#   forestfloor https://polyhaven.com/a/forrest_ground_01
#   scree       https://polyhaven.com/a/aerial_rocks_02
#   snow        https://polyhaven.com/a/snow_02
#   bark        https://polyhaven.com/a/pine_bark
#
# Output, all ETC1S with mipmaps, flipped to match three.js's usual texture orientation:
#   {material}_color_1k.ktx2, {material}_color_2k.ktx2  sRGB colour
#   {material}_normal_1k.ktx2                            OpenGL normal; X in RGB, Y in alpha
#   {material}_arm_1k.ktx2                               R = ambient occlusion, G = roughness, B = metal
# Normal and ARM maps ship at 1k only (2K would push the download past its 13.5 MiB budget), and only
# for rock, grass and bark: the terrain shader can sample 16 textures in all, so forest floor, scree
# and snow borrow grass's and rock's surface maps.
#
# Needs basisu (brew install basis_universal; tested with 2.50) and macOS sips.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo 'usage: scripts/eagle-textures.sh <folder of Poly Haven JPG maps>' >&2
  exit 1
fi
SRC=$1
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/eagle/textures"
MATERIALS=(rock grass forestfloor scree snow bark)
SURFACE_MAPS=(rock grass bark)
QUALITY_COLOR=${QUALITY_COLOR:-70}
QUALITY_NORMAL=${QUALITY_NORMAL:-70}
QUALITY_ARM=${QUALITY_ARM:-50}

command -v basisu >/dev/null || { echo "basisu not found: brew install basis_universal" >&2; exit 1; }
for m in "${MATERIALS[@]}"; do
  for map in color normal arm; do
    [ -f "$SRC/${m}_${map}.jpg" ] || { echo "missing $SRC/${m}_${map}.jpg" >&2; exit 1; }
  done
done

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

encode() { # encode <input> <output> <basisu options...>
  local in=$1 out=$2
  shift 2
  basisu -ktx2 -mipmap -etc1s -effort 3 -y_flip -quiet "$@" -file "$in" -output_file "$out" >/dev/null
  echo "$(basename "$out")  $(( $(stat -f %z "$out") / 1024 )) KiB"
}

for m in "${MATERIALS[@]}"; do
  for map in color normal arm; do
    sips -Z 1024 "$SRC/${m}_${map}.jpg" --out "$TMP/${m}_${map}_1k.jpg" >/dev/null
  done
  encode "$SRC/${m}_color.jpg" "$OUT/${m}_color_2k.ktx2" -quality "$QUALITY_COLOR" -srgb
  encode "$TMP/${m}_color_1k.jpg" "$OUT/${m}_color_1k.ktx2" -quality "$QUALITY_COLOR" -srgb
  if [[ " ${SURFACE_MAPS[*]} " == *" $m "* ]]; then
    encode "$TMP/${m}_normal_1k.jpg" "$OUT/${m}_normal_1k.ktx2" -quality "$QUALITY_NORMAL" -normal_map -separate_rg_to_color_alpha -mip_renorm
    encode "$TMP/${m}_arm_1k.jpg" "$OUT/${m}_arm_1k.ktx2" -quality "$QUALITY_ARM" -linear
  fi
done

du -sh "$OUT"
