const XYA_MAGIC = new Uint8Array([0x58, 0x59, 0x41, 0x31]); // "XYA1"
const XYA_IV_OFFSET = 4;
const XYA_TAG_OFFSET = 16;
const XYA_CIPHERTEXT_OFFSET = 32;
const HEX_64_RE = /^[0-9a-fA-F]{64}$/;

export class ProtectedAssetUnavailableError extends Error {
  constructor(status, message = "Protected avatar asset unavailable") {
    super(message);
    this.name = "ProtectedAssetUnavailableError";
    this.code = "PROTECTED_ASSET_UNAVAILABLE";
    this.status = status;
  }
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || !HEX_64_RE.test(hex.trim())) {
    throw new Error("Invalid AES-256 key format");
  }
  const clean = hex.trim();
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function decryptXyaBuffer(encryptedBuf, keyHex, subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new Error("WebCrypto subtle API is unavailable");
  const bytes = encryptedBuf instanceof Uint8Array
    ? encryptedBuf
    : new Uint8Array(encryptedBuf);
  if (bytes.byteLength <= XYA_CIPHERTEXT_OFFSET) {
    throw new Error("Encrypted XYA payload is too short");
  }
  for (let i = 0; i < XYA_MAGIC.length; i++) {
    if (bytes[i] !== XYA_MAGIC[i]) {
      throw new Error("Invalid XYA1 magic header");
    }
  }

  const iv = bytes.subarray(XYA_IV_OFFSET, XYA_TAG_OFFSET);
  const tag = bytes.subarray(XYA_TAG_OFFSET, XYA_CIPHERTEXT_OFFSET);
  const ciphertext = bytes.subarray(XYA_CIPHERTEXT_OFFSET);

  const combined = new Uint8Array(ciphertext.byteLength + tag.byteLength);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.byteLength);

  const keyBytes = hexToBytes(keyHex);
  try {
    const cryptoKey = await subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
    return await subtle.decrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      cryptoKey,
      combined,
    );
  } finally {
    keyBytes.fill(0);
    combined.fill(0);
  }
}

function resolveApiUrl(pathname, apiBase) {
  if (!apiBase) return pathname;
  return new URL(pathname, apiBase).href;
}

export async function loadProtectedGltf({
  assetId = "xiandeng",
  gltfLoader,
  apiBase = typeof globalThis.__VALLEY_AVATAR_API_BASE__ === "string" ? globalThis.__VALLEY_AVATAR_API_BASE__ : "",
  fetchImpl = globalThis.fetch,
  subtle = globalThis.crypto?.subtle,
} = {}) {
  if (!gltfLoader || typeof gltfLoader.parse !== "function") {
    throw new TypeError("gltfLoader with parse() is required");
  }

  const ticketRes = await fetchImpl(resolveApiUrl("/api/avatar-ticket", apiBase), {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: assetId }),
  });

  if (ticketRes.status === 404 || ticketRes.status === 403) {
    throw new ProtectedAssetUnavailableError(ticketRes.status);
  }
  if (!ticketRes.ok) {
    throw new Error(`Avatar ticket request failed (${ticketRes.status})`);
  }

  const ticket = await ticketRes.json();
  if (!ticket?.url || !ticket?.keyHex) {
    throw new Error("Invalid avatar ticket response");
  }

  const blobUrl = /^https?:\/\//i.test(ticket.url)
    ? ticket.url
    : resolveApiUrl(ticket.url, apiBase);
  const blobRes = await fetchImpl(blobUrl, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (blobRes.status === 404 || blobRes.status === 403) {
    throw new ProtectedAssetUnavailableError(blobRes.status);
  }
  if (!blobRes.ok) {
    throw new Error(`Avatar blob request failed (${blobRes.status})`);
  }

  const encryptedBuf = await blobRes.arrayBuffer();
  let plainBuf;
  try {
    plainBuf = await decryptXyaBuffer(encryptedBuf, ticket.keyHex, subtle);
  } finally {
    new Uint8Array(encryptedBuf).fill(0);
  }

  return await new Promise((resolve, reject) => {
    const wipe = () => {
      try { new Uint8Array(plainBuf).fill(0); } catch {}
    };
    try {
      gltfLoader.parse(
        plainBuf,
        "",
        (gltf) => {
          wipe();
          resolve(gltf);
        },
        (error) => {
          wipe();
          reject(error);
        },
      );
    } catch (error) {
      wipe();
      reject(error);
    }
  });
}
