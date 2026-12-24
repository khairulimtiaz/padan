/* Works out what a piece of clothing is, on the phone, away from the screen so nothing freezes. Sent a small picture, answers with a score per word. */
const base = new URL('vendor/', self.location.href).href, SIZE = 512;
let ready;
const get = async f => { const r = await fetch(base + f); if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); };
async function start() {
  const [ort, model, words] = await Promise.all([import(base + 'ort.wasm.min.mjs'), get('tinyclip.onnx'), get('tinyclip-words.bin')]);
  postMessage({ fetched: true });
  ort.env.wasm.wasmPaths = base; ort.env.wasm.numThreads = 1;
  return { ort, words: new Float32Array(words), run: await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] }) };
}
self.onmessage = async e => {
  const { id, x } = e.data;
  try {
    const { ort, words, run } = await (ready = ready || start()), y = (await run.run({ x: new ort.Tensor('float32', x, [1, 3, 224, 224]) })).y.data, scores = [];
    for (let w = 0; w < words.length / SIZE; w++) { let s = 0; for (let i = 0; i < SIZE; i++) s += y[i] * words[w * SIZE + i]; scores.push(s); }
    postMessage({ id, scores });
  } catch (err) { postMessage({ id, error: String(err) }); }
};
