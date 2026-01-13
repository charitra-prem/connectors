/**
 * Telegram Auth API Routes
 * Multi-step authentication flow via REST API
 */

import { Router } from "express";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { connectorLoader } from "../services/loader";
import { storage } from "../services/storage";

const router = Router();

// Store pending auth sessions
const pendingAuths = new Map<string, {
  client: TelegramClient;
  phoneCodeHash?: string;
  phone?: string;
  createdAt: number;
}>();

// Cleanup old sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, session] of pendingAuths) {
    if (now - session.createdAt > 10 * 60 * 1000) { // 10 min timeout
      session.client.disconnect().catch(() => {});
      pendingAuths.delete(key);
    }
  }
}, 60 * 1000);

function getSessionKey(userId: string): string {
  return `telegram:${userId}`;
}

// POST /auth/telegram/start - Start auth with phone number
router.post("/start", async (req, res) => {
  try {
    const { user_id, phone } = req.body;

    if (!user_id || !phone) {
      return res.status(400).json({ success: false, error: "Missing user_id or phone" });
    }

    // Get Telegram config
    const connector = connectorLoader.get("telegram");
    if (!connector) {
      return res.status(404).json({ success: false, error: "Telegram connector not configured" });
    }

    const mtprotoConfig = connector.config.security_schemes?.mtproto;
    if (!mtprotoConfig) {
      return res.status(500).json({ success: false, error: "Telegram MTProto not configured" });
    }

    const apiId = Number(mtprotoConfig.api_id);
    const apiHash = mtprotoConfig.api_hash;

    if (!apiId || !apiHash) {
      return res.status(500).json({
        success: false,
        error: "Missing TELEGRAM_API_ID or TELEGRAM_API_HASH"
      });
    }

    // Create client
    const stringSession = new StringSession("");
    const client = new TelegramClient(stringSession, apiId, apiHash, {
      connectionRetries: 5,
    });

    await client.connect();

    // Send code request
    const result = await client.sendCode(
      { apiId, apiHash },
      phone
    );

    // Store pending session
    const key = getSessionKey(user_id);
    pendingAuths.set(key, {
      client,
      phoneCodeHash: result.phoneCodeHash,
      phone,
      createdAt: Date.now(),
    });

    res.json({
      success: true,
      message: "Verification code sent",
      phone_code_hash: result.phoneCodeHash,
      next_step: "code",
    });
  } catch (error: any) {
    console.error("[TelegramAuth] Start error:", error);
    res.status(400).json({
      success: false,
      error: error.message || "Failed to start authentication"
    });
  }
});

// POST /auth/telegram/code - Submit verification code
router.post("/code", async (req, res) => {
  try {
    const { user_id, code } = req.body;

    if (!user_id || !code) {
      return res.status(400).json({ success: false, error: "Missing user_id or code" });
    }

    const key = getSessionKey(user_id);
    const pending = pendingAuths.get(key);

    if (!pending) {
      return res.status(400).json({
        success: false,
        error: "No pending auth session. Start with /auth/telegram/start"
      });
    }

    const { client, phone, phoneCodeHash } = pending;

    // Get Telegram config for apiId/apiHash
    const connector = connectorLoader.get("telegram");
    const mtprotoConfig = connector?.config.security_schemes?.mtproto;
    const apiId = Number(mtprotoConfig?.api_id);
    const apiHash = mtprotoConfig?.api_hash;

    try {
      // Try to sign in with code
      const result = await client.invoke(
        new (await import("telegram/tl")).Api.auth.SignIn({
          phoneNumber: phone,
          phoneCodeHash: phoneCodeHash,
          phoneCode: code,
        })
      );

      // Success - save session
      const me = await client.getMe();
      const session = client.session.save() as unknown as string;

      const credentials = {
        session,
        user_id: me.id?.toJSNumber?.() || Number(me.id),
        username: (me as any).username,
        first_name: (me as any).firstName,
      };

      await storage.saveCredentials(user_id, "telegram", credentials);
      pendingAuths.delete(key);

      res.json({
        success: true,
        message: "Successfully authenticated",
        user: {
          id: credentials.user_id,
          username: credentials.username,
          first_name: credentials.first_name,
        },
      });
    } catch (error: any) {
      // Check if 2FA is required
      if (error.message?.includes("SESSION_PASSWORD_NEEDED")) {
        res.json({
          success: true,
          message: "2FA password required",
          next_step: "password",
        });
      } else {
        throw error;
      }
    }
  } catch (error: any) {
    console.error("[TelegramAuth] Code error:", error);
    res.status(400).json({
      success: false,
      error: error.message || "Invalid code"
    });
  }
});

// POST /auth/telegram/password - Submit 2FA password
router.post("/password", async (req, res) => {
  try {
    const { user_id, password } = req.body;

    if (!user_id || !password) {
      return res.status(400).json({ success: false, error: "Missing user_id or password" });
    }

    const key = getSessionKey(user_id);
    const pending = pendingAuths.get(key);

    if (!pending) {
      return res.status(400).json({
        success: false,
        error: "No pending auth session"
      });
    }

    const { client } = pending;

    // Get password info and sign in
    const passwordInfo = await client.invoke(
      new (await import("telegram/tl")).Api.account.GetPassword()
    );

    const { computeCheck } = await import("telegram/Password");
    const passwordCheck = await computeCheck(passwordInfo, password);

    await client.invoke(
      new (await import("telegram/tl")).Api.auth.CheckPassword({
        password: passwordCheck,
      })
    );

    // Success - save session
    const me = await client.getMe();
    const session = client.session.save() as unknown as string;

    const credentials = {
      session,
      user_id: me.id?.toJSNumber?.() || Number(me.id),
      username: (me as any).username,
      first_name: (me as any).firstName,
    };

    await storage.saveCredentials(user_id, "telegram", credentials);
    pendingAuths.delete(key);

    res.json({
      success: true,
      message: "Successfully authenticated",
      user: {
        id: credentials.user_id,
        username: credentials.username,
        first_name: credentials.first_name,
      },
    });
  } catch (error: any) {
    console.error("[TelegramAuth] Password error:", error);
    res.status(400).json({
      success: false,
      error: error.message || "Invalid password"
    });
  }
});

// GET /auth/telegram/status - Check auth status
router.get("/status", async (req, res) => {
  try {
    const { user_id } = req.query;

    if (!user_id) {
      return res.status(400).json({ success: false, error: "Missing user_id" });
    }

    const credentials = await storage.getCredentials(user_id as string, "telegram");

    res.json({
      success: true,
      authenticated: credentials !== null && "session" in credentials,
      user: credentials ? {
        user_id: (credentials as any).user_id,
        username: (credentials as any).username,
        first_name: (credentials as any).first_name,
      } : null,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
