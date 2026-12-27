(function () {
  "use strict";

  /**
   * Google Apps Script Web App URL (`/exec`) backed by `gas/Code.gs`.
   *
   * When set:
   *  - Compositions are loaded from `compositions.json` in Google Drive
   *    (cached in localStorage for fast startup).
   *  - `#admin` hashes the entered password with SHA-256 and verifies it against
   *    the hash stored in `admin-secret.txt` in Drive; every write POST sends
   *    that `secretHash` for server-side verification.
   *
   * Leave empty (`""`) to stay in local-only offline mode.
   */
  const DRIVE_API_URL = "https://script.google.com/macros/s/AKfycbyxKpxZkeNkiwrBlP3gweiVDCZqz_5T_KWwa4-SHb4G6p1rrmRKaG26XIIjXOr3rsyo/exec";

  /**
   * Fallback local passphrase SHA-256 hash — used ONLY when DRIVE_API_URL is empty.
   * Default passphrase: "sahitya-admin"
   * To change it:
   *   node -e "console.log(require('crypto').createHash('sha256').update('YOUR_PASSWORD').digest('hex'))"
   */
  const ADMIN_PASSPHRASE_HASH =
    "7c4a149d167f635d419d73411f495c06dc4dac06ede50cfbc80605893e5373f2";

  // Compact pure-JS SHA-256 fallback for contexts where crypto.subtle is unavailable.
  function sha256Fallback(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const maxWord = Math.pow(2, 32);
    const bytes = Array.from(new TextEncoder().encode(ascii));
    const bitLength = bytes.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate += 1) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
        primeCounter += 1;
      }
    }

    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);

    const words = [];
    for (let i = 0; i < bytes.length; i += 4) {
      words.push(
        ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0,
      );
    }
    words.push(Math.floor(bitLength / maxWord) >>> 0);
    words.push(bitLength >>> 0);

    for (let j = 0; j < words.length; j += 16) {
      const w = words.slice(j, j + 16);
      const oldHash = hash.slice(0, 8);
      for (let i = 0; i < 64; i += 1) {
        if (i >= 16) {
          const w15 = w[i - 15];
          const w2 = w[i - 2];
          const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
          const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        const a = hash[0];
        const e = hash[4];
        const s1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        const ch = (e & hash[5]) ^ (~e & hash[6]);
        const temp1 = (hash[7] + s1 + ch + k[i] + w[i]) | 0;
        const s0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        const maj = (a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]);
        const temp2 = (s0 + maj) | 0;
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i += 1) hash[i] = (hash[i] + oldHash[i]) | 0;
    }

    return hash
      .slice(0, 8)
      .map((n) => (n >>> 0).toString(16).padStart(8, "0"))
      .join("");
  }

  async function sha256Hex(text) {
    if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === "function") {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch {
        // Fall through to JS implementation
      }
    }
    return sha256Fallback(text);
  }

  window.Sahitya = window.Sahitya || {};
  window.Sahitya.config = {
    DRIVE_API_URL,
    ADMIN_PASSPHRASE_HASH,
    sha256Hex,
  };
})();
