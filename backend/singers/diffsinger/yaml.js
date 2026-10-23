// Minimal YAML reader for DiffSinger dsconfig.yaml / vocoder.yaml files:
// top-level `key: value` scalars, `[a, b]` flow lists and `- item` block
// lists. Nested maps are skipped. Not a general YAML parser.

export function parseYaml(text) {
  const out = {};
  let listKey = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const item = line.match(/^\s+-\s+(.*)$/) ?? line.match(/^-\s+(.*)$/);
    if (item && listKey) {
      out[listKey].push(scalar(item[1]));
      continue;
    }
    if (/^\s/.test(line)) continue; // nested map content

    const kv = line.match(/^([A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value === '') {
      out[key] = [];
      listKey = key;
    } else {
      out[key] = value.startsWith('[') ? flowList(value) : scalar(value);
      listKey = null;
    }
  }
  // Keys that only held a nested map end up as empty lists; drop them.
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v) && v.length === 0) delete out[k];
  return out;
}

function flowList(value) {
  const inner = value.replace(/^\[|\]$/g, '').trim();
  return inner ? inner.split(',').map((s) => scalar(s.trim())) : [];
}

function scalar(v) {
  const s = v.trim().replace(/^(['"])(.*)\1$/, '$2');
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s)) return Number(s);
  return s;
}
