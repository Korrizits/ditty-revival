// The Swift bridge owns sessions and native memory. Only typed arrays and
// shapes cross the boundary, including scalar (zero-dimensional) tensors.
export class Tensor {
  constructor(type, data, dims) {
    this.type = type;
    this.data = data;
    this.dims = dims;
    this.size = data.length;
  }
}

export const listSupportedBackends = () => [{name:'cpu',bundled:true}];
export const InferenceSession = {
  async create(path) {
    return {
      run(feeds) {
        if (globalThis.__dittyCancelled?.()) throw Error('Preview cancelled.');
        const outputs = globalThis.__dittyORT(path, feeds);
        if (!outputs) throw Error('The singer did not finish processing this line.');
        return Object.fromEntries(Object.entries(outputs).map(([name,tensor])=>[
          name,new Tensor(tensor.type,tensor.data,tensor.dims),
        ]));
      },
      release() {},
    };
  },
};
