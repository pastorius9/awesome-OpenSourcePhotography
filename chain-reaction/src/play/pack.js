// Decoder for the web bake pack written by tools/pack_bake.py: gunzipped bytes → the same Bake the offline
// renderer loads (values quantized to 1/1024 cm and 1/32767 per quaternion component).
import { Bake } from '../render/bake.js';

export function decodePack(buf) {
  const u8 = new Uint8Array(buf);
  if (u8[0] !== 67 || u8[1] !== 82 || u8[2] !== 66 || u8[3] !== 49) throw new Error('not a bake pack (CRB1)');
  const hl = u8[4] | (u8[5] << 8) | (u8[6] << 16) | (u8[7] << 24);
  const { index, events, qp, qr } = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  let p = 8 + hl;
  // zigzag LEB128 varint
  const next = () => {
    let r = 0, s = 0, b;
    do { b = u8[p++]; r |= (b & 127) << s; s += 7; } while (b & 128);
    return (r >>> 1) ^ -(r & 1);
  };
  let nVals = 0, nFrames = 0;
  for (const tr of index.tracks) { nVals = Math.max(nVals, tr.off + tr.n * 7); nFrames += tr.n; }
  const vals = new Float32Array(nVals), frames = new Int32Array(nFrames);
  let fo = 0;
  for (const tr of index.tracks) {
    const n = tr.n;
    let f = 0;
    for (let k = 0; k < n; k++) { f += next(); frames[fo + k] = f; }
    const F = frames.subarray(fo, fo + n);
    for (let c = 0; c < 7; c++) {
      const sc = c < 3 ? 1 / qp : 1 / qr;
      let q0 = 0, q1 = 0; // the two previous quantized values of this channel
      for (let k = 0; k < n; k++) {
        // prediction: linear extrapolation over evenly spaced keyframes, else the previous value
        const pred = k === 0 ? 0 : k === 1 ? q1 : (F[k] - F[k - 1] === F[k - 1] - F[k - 2] ? 2 * q1 - q0 : q1);
        const q = pred + next();
        vals[tr.off + k * 7 + c] = q * sc;
        q0 = q1; q1 = q;
      }
    }
    fo += n;
  }
  if (p !== u8.length) throw new Error(`bake pack: ${u8.length - p} bytes left over`);
  return new Bake(index, vals, frames, events);
}

// the pack as gzip bytes, or as base64 text of them (web hosts that serve only text and media types) → Bake
export async function unpack(buf) {
  let gz = new Uint8Array(buf);
  if (!(gz[0] === 0x1f && gz[1] === 0x8b)) {
    const b64 = new TextDecoder().decode(gz).trim();
    if (Uint8Array.fromBase64) gz = Uint8Array.fromBase64(b64);
    else {
      const bin = atob(b64);
      gz = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) gz[i] = bin.charCodeAt(i);
    }
  }
  const raw = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return decodePack(raw);
}
