#!/bin/bash
# Build a small standalone FFmpeg CLI. Distribute these exact sources and this
# script alongside the binary. No network protocols, device capture or plugins.
set -euo pipefail
target=$1
cache=$2
self=$(cd "$(dirname "$0")" && pwd)/media.sh
export LC_ALL=C
jobs=3
mkdir -p "$cache/downloads" "$cache/media"
cache=$(cd "$cache" && pwd)
downloads=$cache/downloads
out=$cache/media/$target
ffmpeg=ffmpeg-8.1.4.tar.xz
x264=b35605ace3ddf7c1a5d67a2eb553f034aef41d55
zlib=zlib-1.4.tar.gz
fetch() {
  local path=$downloads/$1
  if [ ! -e "$path" ]; then
    curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 -o "$path.part" "$3"
    mv "$path.part" "$path"
  fi
  echo "$2  $path" | shasum -a 256 -c -
}
case "$target" in
  darwin-arm64) execName=ffmpeg ;;
  win32-x64) execName=ffmpeg.exe ;;
  *) echo "Choose darwin-arm64 or win32-x64." >&2; exit 1 ;;
esac
if [ -f "$out/$execName" ] && cmp -s "$self" "$out/Source/media.sh"; then
  echo "Using $out/$execName"
  exit 0
fi
fetch "$ffmpeg" 8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac \
  "https://ffmpeg.org/releases/$ffmpeg"
fetch x264.tar.gz cd71a7515b0e9a012e1ac9b1f8415bebcaf6fc97d4db32286642ac4c0fbe24f9 \
  "https://code.videolan.org/videolan/x264/-/archive/$x264/x264-$x264.tar.gz"
fetch "$zlib" 02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584 \
  "https://zlib.net/fossils/$zlib"

# Avoid spaces in third-party makefiles, even if the project path has them.
work=$(mktemp -d /tmp/ditty-media.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir -p ffmpeg x264 zlib install
tar xf "$downloads/$ffmpeg" -C ffmpeg --strip-components 1
tar xf "$downloads/x264.tar.gz" -C x264 --strip-components 1
tar xf "$downloads/$zlib" -C zlib --strip-components 1
prefix=$work/install
export PKG_CONFIG_LIBDIR=$prefix/lib/pkgconfig PKG_CONFIG_PATH=
if [ "$target" = win32-x64 ]; then
  cross=x86_64-w64-mingw32-
  for tool in "$cross"gcc "$cross"ar nasm; do
    command -v "$tool" >/dev/null || { echo "Missing $tool (LLVM-MinGW and NASM required)" >&2; exit 1; }
  done
  (cd zlib && make -j "$jobs" -f win32/Makefile.gcc PREFIX="$cross" libz.a)
  mkdir -p "$prefix/include" "$prefix/lib"
  cp zlib/zlib.h zlib/zconf.h "$prefix/include"
  cp zlib/libz.a "$prefix/lib"
  xargs=(--host=x86_64-w64-mingw32 --cross-prefix="$cross")
  fargs=(--arch=x86_64 --target-os=mingw32 --enable-cross-compile --cross-prefix="$cross")
else
  export MACOSX_DEPLOYMENT_TARGET=13.0
  (cd zlib && ./configure --prefix="$prefix" --static && make -j "$jobs" && make install)
  xargs=(--host=aarch64-apple-darwin)
  fargs=(--arch=aarch64 --target-os=darwin)
fi
(cd x264 && ./configure --prefix="$prefix" "${xargs[@]}" \
  --disable-cli --enable-static --enable-pic --disable-opencl --bit-depth=8 --chroma-format=420 \
  && make -j "$jobs" && make install)
(cd ffmpeg && ./configure --prefix="$prefix" "${fargs[@]}" \
  --extra-cflags="-I$prefix/include" --extra-ldflags="-L$prefix/lib" \
  --pkg-config=pkg-config --pkg-config-flags=--static \
  --disable-network --disable-autodetect --disable-debug --disable-doc --disable-devices \
  --disable-everything --disable-ffplay --disable-ffprobe --disable-shared --enable-static \
  --enable-ffmpeg --enable-gpl --enable-libx264 --enable-zlib \
  --enable-protocol=file,pipe \
  --enable-filter=anull,null,aresample,format,aformat,trim,atrim,fps,scale,crop,transpose,hflip,vflip,overlay,setsar,setpts,asetpts,colorchannelmixer \
  --enable-demuxer=wav,mp3,mov,flac,ogg,matroska,aac,gif,image2,rawvideo \
  --enable-muxer=mov,mp4,adts,pcm_f32le \
  --enable-decoder=aac,aac_latm,mp3,mp3float,vorbis,alac,flac,opus,pcm_s16le,pcm_s24le,pcm_s32le,pcm_s16be,pcm_s24be,pcm_u8,pcm_f32le,pcm_f64le,pcm_alaw,pcm_mulaw \
  --enable-decoder=h264,hevc,mpeg4,mjpeg,png,webp,gif,vp8,vp9,prores,rawvideo \
  --enable-parser=aac,aac_latm,mpegaudio,flac,vorbis,opus,h264,hevc,mpeg4video,mjpeg,png,webp,gif,vp8,vp9 \
  --enable-encoder=libx264,aac,pcm_f32le --enable-bsf=aac_adtstoasc,h264_mp4toannexb,hevc_mp4toannexb \
  && grep -q '#define CONFIG_LIBX264_ENCODER 1' config_components.h \
  && grep -q '#define CONFIG_PNG_DECODER 1' config_components.h \
  && make -j "$jobs" "$execName")
mkdir -p "$out/Source"
cp "ffmpeg/$execName" "$out/$execName"
cp "$downloads/$ffmpeg" "$downloads/x264.tar.gz" "$downloads/$zlib" "$out/Source/"
cp ffmpeg/COPYING.GPLv2 "$out/Source/FFmpeg-LICENSE.txt"
cp x264/COPYING "$out/Source/x264-LICENSE.txt"
cp zlib/LICENSE "$out/Source/zlib-LICENSE.txt"
cp "$self" "$out/Source/media.sh"
