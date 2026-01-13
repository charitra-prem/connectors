import open from "open";
import { getAuthHandler, initAuthHandlers } from "../../services/auth-handlers";
import { storage } from "../../services/storage";

// Initialize auth handlers
initAuthHandlers();

// Track if storage initialized
let storageInitialized = false;

interface LoginOptions {
  manual?: boolean;
  apiUrl: string;
  userId: string;
}

export async function loginCommand(
  appId: string,
  options: LoginOptions
): Promise<void> {
  const { apiUrl, userId, manual } = options;

  try {
    // Initialize storage if needed
    if (!storageInitialized) {
      await storage.init();
      storageInitialized = true;
    }

    console.log(`\n🔐 Connecting to ${appId}...\n`);

    // Fetch connector info to determine auth type
    const connectorResponse = await fetch(`${apiUrl}/connectors/${appId}`);
    if (!connectorResponse.ok) {
      console.error(`❌ Connector not found: ${appId}`);
      process.exit(1);
    }

    const { connector } = (await connectorResponse.json()) as { connector: { auth_type: string; security_schemes?: any } };
    const authType = connector.auth_type;

    // Check for non-OAuth auth types that can be handled locally
    if (authType !== "oauth2") {
      const handler = getAuthHandler(authType);
      if (handler) {
        // Get security scheme config
        const schemeConfig = connector.security_schemes?.[authType] || {};

        const result = await handler.login(userId, appId, schemeConfig);

        if (result.success) {
          console.log(`✅ Successfully connected to ${appId}!\n`);
        } else {
          console.error(`❌ Login failed: ${result.error}`);
          process.exit(1);
        }
        return;
      }
    }

    // OAuth flow
    const initiateResponse = await fetch(`${apiUrl}/oauth/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: appId,
        user_id: userId,
        client_type: manual ? "cli-manual" : "cli",
      }),
    });

    if (!initiateResponse.ok) {
      const error = await initiateResponse.json();
      console.error("❌ Failed to initiate OAuth:", (error as any).error);
      process.exit(1);
    }

    const { authorizeUrl, state } = (await initiateResponse.json()) as {
      authorizeUrl: string;
      state: string;
    };

    if (manual) {
      // Manual flow - user copies code
      console.log("📋 Open this URL in your browser:\n");
      console.log(`   ${authorizeUrl}\n`);
      console.log("After authorizing, you'll be redirected to a success page.");
      console.log("The connection will be saved automatically.\n");
    } else {
      // Browser flow
      console.log("🌐 Opening browser for authentication...\n");
      await open(authorizeUrl);

      // Poll for completion
      console.log("⏳ Waiting for authentication...\n");

      const startTime = Date.now();
      const timeout = 5 * 60 * 1000; // 5 minutes

      while (Date.now() - startTime < timeout) {
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const statusResponse = await fetch(`${apiUrl}/oauth/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: userId, app_id: appId }),
        });

        if (statusResponse.ok) {
          const status = (await statusResponse.json()) as { connected: boolean };
          if (status.connected) {
            console.log(`✅ Successfully connected to ${appId}!\n`);
            return;
          }
        }
      }

      console.log("⏰ Authentication timed out. Please try again.\n");
      process.exit(1);
    }
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
