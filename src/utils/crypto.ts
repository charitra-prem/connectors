import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { randomBytes } from "@noble/ciphers/webcrypto";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

import { config } from "../config/env";

function getStorageKey(): Uint8Array | null {
  if (!config.storageEncryptionKey) return null;
  return hexToBytes(config.storageEncryptionKey);
}

export function encryptCredentials(credentials: object): {
  encrypted: string;
  nonce: string;
} {
  const key = getStorageKey();
  if (!key) {
    // No encryption - store as base64 JSON
    const plaintext = JSON.stringify(credentials);
    return {
      encrypted: Buffer.from(plaintext).toString("base64"),
      nonce: "",
    };
  }

  const nonce = randomBytes(24);
  const plaintext = new TextEncoder().encode(JSON.stringify(credentials));
  const cipher = xchacha20poly1305(key, nonce);
  const encrypted = cipher.encrypt(plaintext);

  return {
    encrypted: bytesToHex(encrypted),
    nonce: bytesToHex(nonce),
  };
}

export function decryptCredentials(encrypted: string, nonce: string): object {
  const key = getStorageKey();
  if (!key || !nonce) {
    // No encryption - decode from base64
    const plaintext = Buffer.from(encrypted, "base64").toString("utf-8");
    return JSON.parse(plaintext);
  }

  const cipher = xchacha20poly1305(key, hexToBytes(nonce));
  const plaintext = cipher.decrypt(hexToBytes(encrypted));
  return JSON.parse(new TextDecoder().decode(plaintext));
}

export function generateState(): string {
  return bytesToHex(randomBytes(16));
}
