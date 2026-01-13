import { Router } from "express";
import { initiateOAuth, exchangeCode } from "../services/oauth";
import { storage } from "../services/storage";

const router = Router();

// POST /oauth/initiate - Start OAuth flow
router.post("/initiate", async (req, res) => {
  try {
    const { app_id, user_id, client_type = "web", redirect_uri } = req.body;

    if (!app_id || !user_id) {
      return res.status(400).json({ error: "Missing required fields: app_id, user_id" });
    }

    const result = await initiateOAuth(user_id, app_id, client_type, redirect_uri);

    res.json({
      success: true,
      authorizeUrl: result.authorizeUrl,
      state: result.state,
    });
  } catch (error) {
    console.error("[OAuth] Initiate error:", error);
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to initiate OAuth",
    });
  }
});

// GET /oauth/callback - Handle OAuth provider redirect
router.get("/callback", async (req, res) => {
  try {
    const { code, state, error: oauthError, error_description } = req.query;

    if (oauthError) {
      console.error("[OAuth] Provider error:", oauthError, error_description);
      return res.status(400).send(`
        <html>
          <body>
            <h1>Authentication Failed</h1>
            <p>${error_description || oauthError}</p>
            <script>setTimeout(() => window.close(), 3000)</script>
          </body>
        </html>
      `);
    }

    if (!code || !state) {
      return res.status(400).send(`
        <html>
          <body>
            <h1>Invalid Request</h1>
            <p>Missing code or state parameter</p>
          </body>
        </html>
      `);
    }

    const { credentials, pendingAuth } = await exchangeCode(
      code as string,
      state as string
    );

    // Respond based on client type
    if (pendingAuth.client_type === "web" && pendingAuth.redirect_uri) {
      // Redirect to frontend
      const redirectUrl = new URL(pendingAuth.redirect_uri);
      redirectUrl.searchParams.set("success", "true");
      redirectUrl.searchParams.set("app_id", pendingAuth.app_id);
      return res.redirect(redirectUrl.toString());
    }

    // CLI or no redirect - show success page
    res.send(`
      <html>
        <head>
          <style>
            body { font-family: system-ui, sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background: #f5f5f5; }
            .container { text-align: center; padding: 40px; background: white; border-radius: 12px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
            .success { color: #22c55e; font-size: 48px; }
            h1 { margin: 20px 0 10px; }
            p { color: #666; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="success">✓</div>
            <h1>Connected to ${pendingAuth.app_id}</h1>
            <p>You can close this window.</p>
          </div>
          <script>setTimeout(() => window.close(), 2000)</script>
        </body>
      </html>
    `);
  } catch (error) {
    console.error("[OAuth] Callback error:", error);
    res.status(400).send(`
      <html>
        <body>
          <h1>Authentication Failed</h1>
          <p>${error instanceof Error ? error.message : "Unknown error"}</p>
          <script>setTimeout(() => window.close(), 3000)</script>
        </body>
      </html>
    `);
  }
});

// POST /oauth/status - Check OAuth status (for CLI polling)
router.post("/status", async (req, res) => {
  try {
    const { user_id, app_id } = req.body;

    if (!user_id || !app_id) {
      return res.status(400).json({ error: "Missing required fields: user_id, app_id" });
    }

    const hasCredentials = await storage.hasCredentials(user_id, app_id);

    res.json({
      success: true,
      connected: hasCredentials,
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to check status" });
  }
});

export default router;
