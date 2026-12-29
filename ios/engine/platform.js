// Swift schedules the render queue, reads files and decodes media. Never
// fall back to another process if a new desktop-only feature is added.
function unsupported() {
  throw Error('This operation is unavailable on iPhone.');
}

export const availableParallelism = () => 4;
export const promisify = () => unsupported;
export {
  unsupported as Worker, unsupported as execFile, unsupported as spawn,
  unsupported as spawnSync, unsupported as mkdtemp, unsupported as rm,
  unsupported as readFile, unsupported as writeFile, unsupported as tmpdir,
};
