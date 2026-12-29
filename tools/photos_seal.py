# Item photos -> encrypted static files for the app (public/ph). Key + list stay on this PC in _نظام/photos.json (never in the repo).
# Usage: python photos_seal.py <folder of <ItemCode>.jpg|png> <photos.json> <output folder>
# A replaced photo gets a new version ("code.2") so phones do not keep the old one; a photo already sealed with the same content is skipped.
import os, sys, io, json, hmac, hashlib
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
SRC, KEYF, OUT = sys.argv[1:4]
J = json.load(open(KEYF, encoding='utf8')) if os.path.exists(KEYF) else {'k': os.urandom(32).hex(), 'c': {}}
K = bytes.fromhex(J['k']); os.makedirs(OUT, exist_ok=True)
def one(f):
    code = f.rsplit('.', 1)[0]; raw = open(os.path.join(SRC, f), 'rb').read(); h = hashlib.sha256(raw).hexdigest()[:16]
    old = J['c'].get(code)
    if old and old[1] == h: return code, old, 0
    v = old[0] + 1 if old else 1; ref = code if v == 1 else f'{code}.{v}'
    im = Image.open(io.BytesIO(raw)).convert('RGBA'); bg = Image.new('RGBA', im.size, 'white'); bg.alpha_composite(im); im = bg.convert('RGB'); n = 0
    for t, s in (('s', 160), ('l', 600)):
        o = io.BytesIO(); im.resize((s, s), Image.LANCZOS).save(o, 'WEBP', quality=80)
        iv = os.urandom(12); d = iv + AESGCM(K).encrypt(iv, o.getvalue(), None); n += len(d)
        open(os.path.join(OUT, hmac.new(K, (t + ref).encode(), 'sha256').hexdigest()[:24] + '.bin'), 'wb').write(d)
    return code, [v, h], n
with ThreadPoolExecutor(os.cpu_count()) as p: R = list(p.map(one, sorted(x for x in os.listdir(SRC) if x.lower().endswith(('.jpg', '.png', '.webp')))))
for c, e, _ in R: J['c'][c] = e
json.dump(J, open(KEYF + '.tmp', 'w', encoding='utf8')); os.replace(KEYF + '.tmp', KEYF)
print(len(R), 'photos,', sum(1 for r in R if r[2]), 'new,', round(sum(r[2] for r in R) / 1e6, 1), 'MB')
