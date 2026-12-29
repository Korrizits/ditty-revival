#!/bin/zsh
set -eu
cd -- "${0:A:h}"
# Finder may start Terminal without the Homebrew or user bin directories.
path+=("$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin)
export HOST=127.0.0.1
export PORT=${PORT:-8080}
if [[ "$PORT" != <1-65535> ]]; then
  print -u2 'Choose a port between 1 and 65535.'
  exit 1
fi

# Keep the same origin so a second launch sees the saved library.
if curl --noproxy '*' -fs --max-time 2 "http://$HOST:$PORT/ditty.webmanifest" | cmp -s - web/ditty.webmanifest; then
  exec open "http://localhost:$PORT/"
fi

if ! command -v npm >/dev/null || ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit(major > 20 || major === 20 && minor >= 11 ? 0 : 1);
' 2>/dev/null; then
  print -u2 'Install Node.js 20.11 or newer with npm, then open Start-Ditty.command again.'
  exit 1
fi
if ! command -v "${FFMPEG_PATH:-ffmpeg}" >/dev/null; then
  print -u2 'Video export needs FFmpeg. You can still preview songs and save WAV files.'
fi
if [[ ! -d node_modules ]]; then
  print 'Installing Ditty and its noncommercial singers. The singers need about 626 MB of downloads.'
  npm run setup
fi
print 'Keep this Terminal window open while using Ditty. Press Control-C to stop.'
exec npm start -- --open
