// Hand-encodes tiny ONNX models (protobuf) so the DiffSinger wrapper can be
// exercised through the real onnxruntime-node without a voicebank.

function varint(n) {
  const out = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
}

const key = (field, wire) => varint((field << 3) | wire);
const int = (field, n) => Buffer.concat([key(field, 0), varint(n)]);
const bytes = (field, buf) => Buffer.concat([key(field, 2), varint(buf.length), buf]);
const str = (field, s) => bytes(field, Buffer.from(s, 'utf8'));
const msg = (field, ...parts) => bytes(field, Buffer.concat(parts));

export const FLOAT = 1;
export const INT64 = 7;

// dims: numbers or symbolic names.
export function valueInfo(field, name, elemType, dims) {
  const dimMsgs = dims.map((d) => msg(1, typeof d === 'number' ? int(1, d) : str(2, d)));
  return msg(field, str(1, name), msg(2, msg(1, int(1, elemType), msg(2, ...dimMsgs))));
}

export function node(op, inputs, outputs, attrs = []) {
  return msg(1, ...inputs.map((i) => str(1, i)), ...outputs.map((o) => str(2, o)), str(4, op), ...attrs);
}

export function intsAttr(name, values) {
  return msg(5, str(1, name), ...values.map((v) => int(8, v)), int(20, 7));
}

export function model(nodes, inputs, outputs) {
  const graph = msg(7, ...nodes, str(2, 'g'), ...inputs.map((i) => valueInfo(11, ...i)), ...outputs.map((o) => valueInfo(12, ...o)));
  return Buffer.concat([int(1, 6), msg(8, str(1, ''), int(2, 11)), graph]);
}
