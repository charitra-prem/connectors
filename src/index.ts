import express from "express";
import cors from "cors";

import { config, validateConfig } from "./config/env";
import { connectorLoader } from "./services/loader";
import { storage } from "./services/storage";
import { initAuthHandlers } from "./services/auth-handlers";

import oauthRoutes from "./routes/oauth";
import credentialsRoutes from "./routes/credentials";
import executeRoutes from "./routes/execute";
import connectorsRoutes from "./routes/connectors";
import telegramAuthRoutes from "./routes/auth-telegram";

async function main() {
  // Validate configuration
  validateConfig();

  // Initialize services
  await storage.init();
  await connectorLoader.init();
  initAuthHandlers();

  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());

  // Routes
  app.use("/oauth", oauthRoutes);
  app.use("/credentials", credentialsRoutes);
  app.use("/execute", executeRoutes);
  app.use("/connectors", connectorsRoutes);
  app.use("/auth/telegram", telegramAuthRoutes);

  // Health check
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      connectors: connectorLoader.listConnectors().map((c) => c.app_id),
    });
  });

  // Root info
  app.get("/", (req, res) => {
    res.json({
      name: "pcci-connector-bmm",
      version: "0.1.0",
      description: "Standalone Connector API for PCCI",
      endpoints: {
        connectors: {
          list: "GET /connectors",
          get: "GET /connectors/:app_id",
        },
        oauth: {
          initiate: "POST /oauth/initiate",
          callback: "GET /oauth/callback",
          status: "POST /oauth/status",
        },
        credentials: {
          list: "GET /credentials?user_id=xxx",
          check: "GET /credentials/:app_id?user_id=xxx",
          delete: "DELETE /credentials/:app_id?user_id=xxx",
          refresh: "POST /credentials/:app_id/refresh",
        },
        execute: {
          run: "POST /execute",
        },
        auth_telegram: {
          start: "POST /auth/telegram/start {user_id, phone}",
          code: "POST /auth/telegram/code {user_id, code}",
          password: "POST /auth/telegram/password {user_id, password}",
          status: "GET /auth/telegram/status?user_id=xxx",
        },
      },
    });
  });

  // Error handler
  app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("[Server] Error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  // Start server
  app.listen(config.port, () => {
    console.log(`
╔═══════════════════════════════════════════════════════════╗
║           pcci-connector-bmm v0.1.0                       ║
╠═══════════════════════════════════════════════════════════╣
║  Server:     http://localhost:${config.port}                       ║
║  Callback:   ${config.callbackUrl.padEnd(43)}║
║  Connectors: ${connectorLoader.listConnectors().map((c) => c.app_id).join(", ").padEnd(43) || "none".padEnd(43)}║
╚═══════════════════════════════════════════════════════════╝
    `);
  });
}

main().catch((error) => {
  console.error("[Server] Failed to start:", error);
  process.exit(1);
});
