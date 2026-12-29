import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

let cached;

// Finds ffmpeg: FFMPEG_PATH, then PATH, then winget's install folders on
// Windows (a fresh winget install isn't on PATH until a new shell starts).
// Returns null when none is found.
export function findFfmpeg() {
  if (cached !== undefined) return cached;
  const candidates = [process.env.FFMPEG_PATH, 'ffmpeg'];
  const local = process.env.LOCALAPPDATA;
  if (local) {
    candidates.push(join(local, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'));
    const pkgs = join(local, 'Microsoft', 'WinGet', 'Packages');
    if (existsSync(pkgs)) {
      for (const pkg of readdirSync(pkgs).filter((p) => p.toLowerCase().includes('ffmpeg'))) {
        for (const build of safeList(join(pkgs, pkg))) candidates.push(join(pkgs, pkg, build, 'bin', 'ffmpeg.exe'));
      }
    }
  }
  cached = candidates.filter(Boolean).find((c) => spawnSync(c, ['-version'], { windowsHide:true, stdio: 'ignore' }).status === 0) ?? null;
  return cached;
}

function safeList(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
