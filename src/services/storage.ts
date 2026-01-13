import { Database } from "bun:sqlite";
import path from "node:path";
import { existsSync, mkdirSync } from "node:fs";

import { config } from "../config/env";
import { decryptCredentials, encryptCredentials } from "../utils/crypto";
import type { Credentials, PendingAuth, StoredCredential } from "../types";

const PENDING_AUTH_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes

class Storage {
  private db: Database | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    // Ensure data directory exists
    if (!existsSync(config.dataDir)) {
      mkdirSync(config.dataDir, { recursive: true });
    }

    const dbPath = path.join(config.dataDir, "credentials.db");
    this.db = new Database(dbPath);

    // Create tables
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS credentials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        encrypted_credentials TEXT NOT NULL,
        nonce TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(user_id, app_id)
      );

      CREATE TABLE IF NOT EXISTS pending_auth (
        state TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        app_id TEXT NOT NULL,
        client_type TEXT NOT NULL,
        redirect_uri TEXT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_credentials_user ON credentials(user_id);
      CREATE INDEX IF NOT EXISTS idx_pending_auth_expires ON pending_auth(expires_at);
    `);

    // Cleanup expired pending auth on startup
    this.cleanupExpiredPendingAuth();

    console.log("[Storage] Database initialized at:", dbPath);
  }

  private getDb(): Database {
    if (!this.db) throw new Error("Storage not initialized");
    return this.db;
  }

  // Pending Auth methods
  async savePendingAuth(auth: PendingAuth): Promise<void> {
    const db = this.getDb();
    db.prepare(`
      INSERT OR REPLACE INTO pending_auth (state, user_id, app_id, client_type, redirect_uri, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      auth.state,
      auth.user_id,
      auth.app_id,
      auth.client_type,
      auth.redirect_uri || null,
      auth.created_at,
      auth.expires_at
    );
  }

  async getPendingAuth(state: string): Promise<PendingAuth | null> {
    const db = this.getDb();
    const row = db
      .prepare("SELECT * FROM pending_auth WHERE state = ? AND expires_at > ?")
      .get(state, Date.now()) as any;

    if (!row) return null;

    return {
      state: row.state,
      user_id: row.user_id,
      app_id: row.app_id,
      client_type: row.client_type,
      redirect_uri: row.redirect_uri,
      created_at: row.created_at,
      expires_at: row.expires_at,
    };
  }

  async deletePendingAuth(state: string): Promise<void> {
    const db = this.getDb();
    db.prepare("DELETE FROM pending_auth WHERE state = ?").run(state);
  }

  private cleanupExpiredPendingAuth(): void {
    const db = this.getDb();
    const result = db.prepare("DELETE FROM pending_auth WHERE expires_at < ?").run(Date.now());
    if (result.changes > 0) {
      console.log("[Storage] Cleaned up expired pending auth:", result.changes);
    }
  }

  // Credential methods
  async saveCredentials(userId: string, appId: string, credentials: Credentials): Promise<void> {
    const db = this.getDb();
    const { encrypted, nonce } = encryptCredentials(credentials as object);
    const now = Date.now();

    db.prepare(`
      INSERT OR REPLACE INTO credentials (user_id, app_id, encrypted_credentials, nonce, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, appId, encrypted, nonce, now, now);
  }

  async getCredentials(userId: string, appId: string): Promise<Credentials | null> {
    const db = this.getDb();
    const row = db
      .prepare("SELECT encrypted_credentials, nonce FROM credentials WHERE user_id = ? AND app_id = ?")
      .get(userId, appId) as any;

    if (!row) return null;

    try {
      return decryptCredentials(row.encrypted_credentials, row.nonce) as Credentials;
    } catch (error) {
      console.error("[Storage] Failed to decrypt credentials:", error);
      return null;
    }
  }

  async listCredentials(userId: string): Promise<Array<{ app_id: string; created_at: number }>> {
    const db = this.getDb();
    const rows = db
      .prepare("SELECT app_id, created_at FROM credentials WHERE user_id = ?")
      .all(userId) as any[];

    return rows.map((r) => ({ app_id: r.app_id, created_at: r.created_at }));
  }

  async deleteCredentials(userId: string, appId: string): Promise<boolean> {
    const db = this.getDb();
    const result = db
      .prepare("DELETE FROM credentials WHERE user_id = ? AND app_id = ?")
      .run(userId, appId);
    return result.changes > 0;
  }

  async hasCredentials(userId: string, appId: string): Promise<boolean> {
    const db = this.getDb();
    const row = db
      .prepare("SELECT 1 FROM credentials WHERE user_id = ? AND app_id = ?")
      .get(userId, appId);
    return !!row;
  }

  // Create pending auth with default expiry
  createPendingAuth(
    userId: string,
    appId: string,
    clientType: "web" | "cli" | "cli-manual",
    redirectUri?: string
  ): PendingAuth {
    const now = Date.now();
    return {
      state: "", // Will be set by caller
      user_id: userId,
      app_id: appId,
      client_type: clientType,
      redirect_uri: redirectUri,
      created_at: now,
      expires_at: now + PENDING_AUTH_EXPIRY_MS,
    };
  }
}

export const storage = new Storage();
