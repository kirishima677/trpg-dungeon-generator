"""Independent seed-derivation-v1 reference using Python standard-library NFC/SHA-256."""
import hashlib
import json
import struct
import unicodedata

def field(text):
    data = unicodedata.normalize('NFC', text).encode('utf-8')
    return struct.pack('>I', len(data)) + data

vectors = []
for seed, path in [('a', []), ('00123', ['graph']), ('ゴブリンの地下迷宮', ['encounter', 'room-001', 'quantity']), (' e\u0301 ', ['room/001', 'selection']), ('seed', ['room', '001/selection']), ('seed', [''])]:
    data = b'trpg-dungeon-random:seed-derivation-v1\0' + field(seed) + struct.pack('>I', len(path)) + b''.join(field(segment) for segment in path)
    digest = hashlib.sha256(data).digest()
    state = list(struct.unpack('>4I', digest[:16]))
    if not any(state):
        state[0] = 0x9e3779b9
    vectors.append({'seed': seed, 'path': path, 'encodedHex': data.hex(), 'sha256': digest.hex(), 'state': state})
print(json.dumps(vectors, ensure_ascii=False, indent=2))
