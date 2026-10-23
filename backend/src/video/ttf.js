import { readFileSync } from 'node:fs';

// Reads just enough of a TrueType font (head, hhea, hmtx, cmap format 4) to
// measure text advance widths, so words can be sized to fill the frame.
export function loadFontMetrics(path) {
  const buf = readFileSync(path);
  const tables = {};
  const numTables = buf.readUInt16BE(4);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables[buf.toString('ascii', rec, rec + 4)] = buf.readUInt32BE(rec + 8);
  }
  for (const t of ['head', 'hhea', 'hmtx', 'cmap']) if (tables[t] == null) throw new Error(`${path}: missing ${t} table`);

  const unitsPerEm = buf.readUInt16BE(tables.head + 18);
  const numHMetrics = buf.readUInt16BE(tables.hhea + 34);
  const ascender = buf.readInt16BE(tables.hhea + 4);
  const descender = buf.readInt16BE(tables.hhea + 6);
  const advance = (glyph) => buf.readUInt16BE(tables.hmtx + 4 * Math.min(glyph, numHMetrics - 1));
  const glyphFor = cmap4(buf, tables.cmap);

  return {
    // Width in ems (multiply by font size for pixels).
    measure(text) {
      let units = 0;
      for (const ch of text) units += advance(glyphFor(ch.codePointAt(0)));
      return units / unitsPerEm;
    },
    // Line height in ems.
    lineHeight: (ascender - descender) / unitsPerEm,
  };
}

function cmap4(buf, cmap) {
  const n = buf.readUInt16BE(cmap + 2);
  let sub = null;
  for (let i = 0; i < n; i++) {
    const rec = cmap + 4 + i * 8;
    const platform = buf.readUInt16BE(rec);
    const encoding = buf.readUInt16BE(rec + 2);
    const offset = cmap + buf.readUInt32BE(rec + 4);
    if (buf.readUInt16BE(offset) === 4 && (platform === 3 || platform === 0) && (encoding === 1 || platform === 0)) {
      sub = offset;
      break;
    }
  }
  if (sub == null) return () => 0;

  const segX2 = buf.readUInt16BE(sub + 6);
  const ends = sub + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const rangeOffsets = deltas + segX2;
  return (code) => {
    for (let i = 0; i < segX2; i += 2) {
      if (code > buf.readUInt16BE(ends + i)) continue;
      const start = buf.readUInt16BE(starts + i);
      if (code < start) return 0;
      const delta = buf.readInt16BE(deltas + i);
      const ro = buf.readUInt16BE(rangeOffsets + i);
      if (ro === 0) return (code + delta) & 0xffff;
      const g = buf.readUInt16BE(rangeOffsets + i + ro + 2 * (code - start));
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}
