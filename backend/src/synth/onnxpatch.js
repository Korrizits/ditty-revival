// In-memory ONNX surgery on a Piper (VITS) voice around its duration node,
// the graph's single Ceil (frames per phoneme id):
//   'durations-out': also return the predicted durations as an output
//   'durations-in':  take the durations as an input instead of predicting
// With both, the singer reads where every phoneme falls in a spoken phrase
// and then has the phrase spoken again with the vowels it needs longer.
// Only the top-level graph field and the Ceil node are rewritten; the rest
// of the protobuf (weights and all) is copied byte for byte. The voice file
// on disk is never changed.

export const DURATIONS = '/Ceil_output_0';

const varint = (n) => {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    out.push(b);
  } while (n > 0);
  return Buffer.from(out);
};

// Top-level protobuf fields of b[start, end): { field, wire, at, start, end }
// with [start, end) the payload of length-delimited fields.
function* fields(b, start = 0, end = b.length) {
  let p = start;
  while (p < end) {
    const at = p;
    let key = 0;
    let shift = 0;
    let byte;
    do {
      byte = b[p++];
      key += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    const field = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 2) {
      let len = 0;
      shift = 0;
      do {
        byte = b[p++];
        len += (byte & 0x7f) * 2 ** shift;
        shift += 7;
      } while (byte & 0x80);
      yield { field, wire, at, start: p, end: p + len };
      p += len;
      continue;
    }
    if (wire === 0) {
      do byte = b[p++];
      while (byte & 0x80);
    } else if (wire === 1) p += 8;
    else if (wire === 5) p += 4;
    else throw new Error(`unsupported protobuf wire type ${wire}`);
    yield { field, wire, at, start: p, end: p };
  }
}

const lenField = (field, payload) => Buffer.concat([varint(field * 8 + 2), varint(payload.length), payload]);
const str = (s) => Buffer.from(s, 'utf8');
// ValueInfoProto { name, type: TypeProto { tensor_type: { elem_type: FLOAT } } }
const floatValue = (name) => Buffer.concat([lenField(1, str(name)), lenField(2, lenField(1, Buffer.from([8, 1])))]);

// ModelProto.graph = 7; GraphProto.node = 1, .input = 11, .output = 12;
// NodeProto.output = 2, .op_type = 4.
export function patchPiper(bytes, mode) {
  const b = Buffer.from(bytes);
  let graph;
  for (const f of fields(b)) if (f.field === 7 && f.wire === 2) graph = f;
  if (!graph) throw new Error('no graph in model');
  const parts = [];
  let found = false;
  for (const f of fields(b, graph.start, graph.end)) {
    if (f.field === 1 && f.wire === 2) {
      let ceil = false;
      for (const g of fields(b, f.start, f.end)) if (g.field === 4 && b.toString('utf8', g.start, g.end) === 'Ceil') ceil = true;
      if (ceil) {
        found = true;
        if (mode === 'durations-in') {
          // Rename its output, so the nodes reading the durations read the
          // new graph input instead.
          const node = [];
          for (const g of fields(b, f.start, f.end)) {
            if (g.field === 2 && b.toString('utf8', g.start, g.end) === DURATIONS) node.push(lenField(2, str(`${DURATIONS}_predicted`)));
            else node.push(b.subarray(g.at, g.end));
          }
          parts.push(lenField(1, Buffer.concat(node)));
          continue;
        }
      }
    }
    parts.push(b.subarray(f.at, f.end));
  }
  if (!found) throw new Error('no duration (Ceil) node in this voice');
  if (mode === 'durations-out') parts.push(lenField(12, floatValue(DURATIONS)));
  else if (mode === 'durations-in') parts.push(lenField(11, floatValue(DURATIONS)));
  else throw new Error(`unknown patch mode ${mode}`);
  return Buffer.concat([b.subarray(0, graph.at), lenField(7, Buffer.concat(parts)), b.subarray(graph.end)]);
}
