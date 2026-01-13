import path from "node:path";

export const config = {
  port: Number(process.env.PORT) || 3005,
  nodeEnv: process.env.NODE_ENV || "development",

  // OAuth callback configuration
  callbackBaseUrl: process.env.CALLBACK_BASE_URL || "http://localhost:3005",

  // Storage encryption key (256-bit hex)
  storageEncryptionKey: process.env.STORAGE_ENCRYPTION_KEY || "",

  // Paths
  definitionsDir: process.env.DEFINITIONS_DIR || path.join(import.meta.dir, "../../definitions"),
  dataDir: process.env.DATA_DIR || path.join(import.meta.dir, "../../data"),

  // Get callback URL for OAuth
  get callbackUrl(): string {
    return `${this.callbackBaseUrl}/oauth/callback`;
  },
};

export function validateConfig(): void {
  if (!config.storageEncryptionKey) {
    console.warn(
      "[Config] WARNING: STORAGE_ENCRYPTION_KEY not set. Credentials will be stored unencrypted!"
    );
  } else if (config.storageEncryptionKey.length !== 64) {
    throw new Error("STORAGE_ENCRYPTION_KEY must be a 64-character hex string (256 bits)");
  }
}
