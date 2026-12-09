#!/usr/bin/env python3
"""Pack the physics bake for the web player: bake/bake.* (32 MB of float32) -> one gzip file of a few MB.

  python3 tools/pack_bake.py [bake/bake] [out/web/bake.pack]

Every keyframe value is quantized (positions to 1/1024 cm, quaternion components to 1/32767), predicted from the
previous keyframes of its track (linear extrapolation when the keyframe spacing is even, else the previous value),
and the residual is stored as a zigzag varint, channel by channel. Keyframe numbers are stored as varint deltas.
The decoder (src/play/pack.js) rebuilds exactly the same quantized values, so the browser samples the same tracks.

File (after gunzip): 'CRB1', u32 header length, header JSON (bake index + events + quanta), varint stream.
"""
import gzip, json, struct, sys
import numpy as np

QP = 1024.0      # position quantum (1/1024 cm)
QR = 32767.0     # quaternion component quantum


def zigzag(r):
    r = r.astype(np.int64)
    return ((r << 1) ^ (r >> 63)).astype(np.uint64)


def varints(u):
    """LEB128 bytes of a uint64 array (vectorized)."""
    u = u.astype(np.uint64)
    nb = np.ones(len(u), dtype=np.int64)
    t = u >> np.uint64(7)
    while True:
        m = t > 0
        if not m.any():
            break
        nb += m
        t = t >> np.uint64(7)
    out = np.empty(int(nb.sum()), dtype=np.uint8)
    starts = np.concatenate([[0], np.cumsum(nb)[:-1]])
    for j in range(int(nb.max())):
        sel = nb > j
        b = (u[sel] >> np.uint64(7 * j)) & np.uint64(0x7F)
        more = (nb[sel] > j + 1).astype(np.uint64) << np.uint64(7)
        out[starts[sel] + j] = (b | more).astype(np.uint8)
    return out


def residuals(q, f):
    """q: (n, c) int64 quantized values, f: (n,) keyframe numbers -> (n, c) prediction residuals."""
    n = len(q)
    pred = np.zeros_like(q)
    if n > 1:
        pred[1:] = q[:-1]
    if n > 2:
        even = (f[2:] - f[1:-1]) == (f[1:-1] - f[:-2])
        lin = 2 * q[1:-1] - q[:-2]
        pred[2:][even] = lin[even]
    return q - pred


def main():
    base = sys.argv[1] if len(sys.argv) > 1 else 'bake/bake'
    out = sys.argv[2] if len(sys.argv) > 2 else 'out/web/bake.pack'
    ix = json.load(open(base + '.json'))
    ev = json.load(open(base + '.events.json'))
    vals = np.fromfile(base + '.vals.bin', dtype='<f4').astype(np.float64)
    frames = np.fromfile(base + '.frames.bin', dtype='<i4').astype(np.int64)
    parts, fo = [], 0
    for tr in ix['tracks']:
        n = tr['n']
        f = frames[fo:fo + n]; fo += n
        v = vals[tr['off']:tr['off'] + n * 7].reshape(n, 7)
        q = np.empty((n, 7), dtype=np.int64)
        q[:, :3] = np.round(v[:, :3] * QP)
        q[:, 3:] = np.round(v[:, 3:] * QR)
        fd = np.diff(np.concatenate([[0], f]))
        parts.append(zigzag(fd))
        r = residuals(q, f)
        for c in range(7):
            parts.append(zigzag(r[:, c]))
    stream = varints(np.concatenate(parts)).tobytes()
    head = json.dumps({'index': ix, 'events': ev, 'qp': QP, 'qr': QR}, separators=(',', ':')).encode()
    raw = b'CRB1' + struct.pack('<I', len(head)) + head + stream
    with open(out, 'wb') as fh:
        fh.write(gzip.compress(raw, 9, mtime=0))
    import os
    print(f'{len(ix["tracks"])} tracks, {len(frames)} keyframes: stream {len(stream)/1e6:.2f} MB, '
          f'header {len(head)/1e6:.2f} MB -> {out} {os.path.getsize(out)/1e6:.2f} MB')


if __name__ == '__main__':
    main()
