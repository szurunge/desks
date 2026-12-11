// Sealing (encryption) with the browser's WebCrypto. No library. See docs/plan/platform.md 4.
//
// seal(key, bytes) -> [1 byte format][12 byte random IV][AES-256-GCM ciphertext + tag]
// A key comes from a passphrase (PBKDF2-SHA-256) or is a sync vault's data key.
// Works in browsers and in Node 20 (tests), which both have crypto.subtle.
(function () {
  'use strict';
  const PA = window.PA;
  const subtle = () => {
    const c = window.crypto || globalThis.crypto;
    if (!c || !c.subtle) throw new Error('This browser cannot encrypt. Open the page over https or on localhost.');
    return c.subtle;
  };

  const FORMAT = 1;
  const ITERATIONS = 600000;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  class WrongKeyError extends Error {
    constructor() {
      super('Wrong passphrase, or the file is damaged.');
      this.name = 'WrongKeyError';
    }
  }

  const C = (PA.crypto = { FORMAT, ITERATIONS, WrongKeyError });

  C.randomBytes = (n) => (window.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));
  C.utf8 = (s) => enc.encode(s);
  C.text = (bytes) => dec.decode(bytes);

  C.toBase64 = function (bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  C.fromBase64 = function (b64) {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };
  C.hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

  C.sha256Hex = async (bytes) => C.hex(new Uint8Array(await subtle().digest('SHA-256', bytes)));

  // Key from a passphrase. extractable=false: the key can seal and open, never be read out.
  C.deriveKey = async function (passphrase, salt, iterations) {
    const base = await subtle().importKey('raw', enc.encode(String(passphrase).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iterations || ITERATIONS },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
  };

  C.seal = async function (key, bytes) {
    const iv = C.randomBytes(12);
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const out = new Uint8Array(1 + 12 + ct.length);
    out[0] = FORMAT;
    out.set(iv, 1);
    out.set(ct, 13);
    return out;
  };

  C.open = async function (key, sealed) {
    if (!sealed || sealed.length < 13 + 16 || sealed[0] !== FORMAT) throw new WrongKeyError();
    try {
      return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: sealed.subarray(1, 13) }, key, sealed.subarray(13)));
    } catch (e) {
      throw new WrongKeyError();
    }
  };

  // gzip / gunzip through CompressionStream (browsers 2023+, Node 18+).
  async function pipe(bytes, stream) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }
  C.gzip = (bytes) => pipe(bytes, new CompressionStream('gzip'));
  C.gunzip = (bytes) => pipe(bytes, new DecompressionStream('gzip'));

  // Seal with a passphrase in one step. The salt and iteration count travel with the result.
  C.sealWithPassphrase = async function (passphrase, bytes) {
    const salt = C.randomBytes(16);
    const key = await C.deriveKey(passphrase, salt, ITERATIONS);
    return { salt: C.toBase64(salt), iterations: ITERATIONS, data: await C.seal(key, bytes) };
  };
  C.openWithPassphrase = async function (passphrase, box) {
    const key = await C.deriveKey(passphrase, C.fromBase64(box.salt), box.iterations);
    return C.open(key, box.data);
  };

  // ---------- sync vault: two-level keys (platform.md 4) ----------
  // The data key (random AES-256) seals the document and every file. The passphrase key
  // only wraps the data key, so changing the passphrase re-wraps one small value.
  // vault.json = { format, salt, iterations, iv, wrapped }  (nothing secret in it)
  const AES = { name: 'AES-GCM', length: 256 };
  const USES = ['encrypt', 'decrypt'];

  async function wrap(passphrase, dataKey, iterations) {
    const salt = C.randomBytes(16), iv = C.randomBytes(12);
    const it = iterations || ITERATIONS;
    const passKey = await C.deriveKey(passphrase, salt, it);
    const wrapped = new Uint8Array(await subtle().wrapKey('raw', dataKey, passKey, { name: 'AES-GCM', iv }));
    return { format: FORMAT, salt: C.toBase64(salt), iterations: it, iv: C.toBase64(iv), wrapped: C.toBase64(wrapped) };
  }

  // Unwrap the data key. extractable=true only while re-wrapping for a new passphrase.
  C.openVault = async function (passphrase, vault, extractable) {
    if (!vault || vault.format !== FORMAT) throw new Error('This vault was made by a newer version of the app. Update the app.');
    const passKey = await C.deriveKey(passphrase, C.fromBase64(vault.salt), vault.iterations);
    try {
      return await subtle().unwrapKey('raw', C.fromBase64(vault.wrapped), passKey, { name: 'AES-GCM', iv: C.fromBase64(vault.iv) }, AES, !!extractable, USES);
    } catch (e) {
      throw new WrongKeyError();
    }
  };

  // A new vault. Returns the vault record and the data key (not extractable).
  C.newVault = async function (passphrase, iterations) {
    const dataKey = await subtle().generateKey(AES, true, USES);
    const vault = await wrap(passphrase, dataKey, iterations);
    return { vault, key: await C.openVault(passphrase, vault) };
  };

  // Same data key, new passphrase. Throws WrongKeyError if the old passphrase is wrong.
  C.changeVaultPassphrase = async function (oldPassphrase, newPassphrase, vault, iterations) {
    const dataKey = await C.openVault(oldPassphrase, vault, true);
    return wrap(newPassphrase, dataKey, iterations || vault.iterations);
  };

  // JSON <-> sealed bytes (gzip first).
  C.sealJson = async (key, value) => C.seal(key, await C.gzip(C.utf8(JSON.stringify(value))));
  C.openJson = async (key, sealed) => JSON.parse(C.text(await C.gunzip(await C.open(key, sealed))));
})();
