import { Router } from "express";
import { storage } from "../services/storage";
import { refreshToken } from "../services/oauth";

const router = Router();

// GET /credentials - List connected connectors for a user
router.get("/", async (req, res) => {
  try {
    const { user_id } = req.query;

    if (!user_id) {
      return res.status(400).json({ error: "Missing required query param: user_id" });
    }

    const credentials = await storage.listCredentials(user_id as string);

    res.json({
      success: true,
      credentials: credentials.map((c) => ({
        app_id: c.app_id,
        connected_at: new Date(c.created_at).toISOString(),
      })),
    });
  } catch (error) {
    console.error("[Credentials] List error:", error);
    res.status(500).json({ error: "Failed to list credentials" });
  }
});

// GET /credentials/:app_id - Check if credentials exist
router.get("/:app_id", async (req, res) => {
  try {
    const { app_id } = req.params;
    const { user_id } = req.query;

    if (!user_id) {
      return res.status(400).json({ error: "Missing required query param: user_id" });
    }

    const hasCredentials = await storage.hasCredentials(user_id as string, app_id);

    res.json({
      success: true,
      app_id,
      connected: hasCredentials,
    });
  } catch (error) {
    console.error("[Credentials] Check error:", error);
    res.status(500).json({ error: "Failed to check credentials" });
  }
});

// DELETE /credentials/:app_id - Disconnect a connector
router.delete("/:app_id", async (req, res) => {
  try {
    const { app_id } = req.params;
    const { user_id } = req.query;

    if (!user_id) {
      return res.status(400).json({ error: "Missing required query param: user_id" });
    }

    const deleted = await storage.deleteCredentials(user_id as string, app_id);

    res.json({
      success: true,
      deleted,
    });
  } catch (error) {
    console.error("[Credentials] Delete error:", error);
    res.status(500).json({ error: "Failed to delete credentials" });
  }
});

// POST /credentials/:app_id/api-key - Set API key credentials (for non-OAuth connectors like Telegram)
router.post("/:app_id/api-key", async (req, res) => {
  try {
    const { app_id } = req.params;
    const { user_id, api_key } = req.body;

    if (!user_id || !api_key) {
      return res.status(400).json({ error: "Missing required fields: user_id, api_key" });
    }

    await storage.saveCredentials(user_id, app_id, { api_key });

    res.json({
      success: true,
      message: `API key saved for ${app_id}`,
    });
  } catch (error) {
    console.error("[Credentials] Set API key error:", error);
    res.status(500).json({ error: "Failed to save API key" });
  }
});

// POST /credentials/:app_id/refresh - Refresh token
router.post("/:app_id/refresh", async (req, res) => {
  try {
    const { app_id } = req.params;
    const { user_id } = req.body;

    if (!user_id) {
      return res.status(400).json({ error: "Missing required field: user_id" });
    }

    const newCredentials = await refreshToken(user_id, app_id);

    if (!newCredentials) {
      return res.status(400).json({
        success: false,
        error: "Unable to refresh token. Please reconnect.",
      });
    }

    res.json({
      success: true,
      message: "Token refreshed successfully",
    });
  } catch (error) {
    console.error("[Credentials] Refresh error:", error);
    res.status(500).json({ error: "Failed to refresh credentials" });
  }
});

export default router;
