import { Router } from "express";
import { connectorLoader } from "../services/loader";
import { storage } from "../services/storage";
import { executeFunction } from "../services/executor";
import { refreshToken } from "../services/oauth";
import { getAuthHandler } from "../services/auth-handlers";
import type { FunctionArgs, OAuth2Credentials } from "../types";

const router = Router();

// POST /execute - Execute a connector function
router.post("/", async (req, res) => {
  try {
    const { user_id, app_id, function_name, arguments: args = {} } = req.body;

    if (!user_id || !app_id || !function_name) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: user_id, app_id, function_name",
      });
    }

    // Get connector definition
    const connector = connectorLoader.get(app_id);
    if (!connector) {
      return res.status(404).json({
        success: false,
        error: `Connector not found: ${app_id}`,
      });
    }

    // Get function definition
    const functionDef = connector.functions.find((f) => f.name === function_name);
    if (!functionDef) {
      return res.status(404).json({
        success: false,
        error: `Function not found: ${function_name}`,
        available_functions: connector.functions.map((f) => f.name),
      });
    }

    // Determine auth type and check credentials
    const schemes = connector.config.security_schemes || {};
    const authType = Object.keys(schemes)[0];
    const authHandler = authType ? getAuthHandler(authType) : null;

    // Check credentials based on auth type
    let credentials = await storage.getCredentials(user_id, app_id);

    // For auth handler types, check via handler
    if (authHandler && authType !== "oauth2") {
      const hasAuth = await authHandler.hasCredentials(user_id, app_id, schemes[authType]);
      if (!hasAuth) {
        return res.status(401).json({
          success: false,
          error: "Not connected. Please authenticate first.",
          action: "login_required",
          auth_type: authType,
        });
      }
    } else if (!credentials) {
      return res.status(401).json({
        success: false,
        error: "Not connected. Please authenticate first.",
        action: "oauth_required",
      });
    }

    // Parse arguments into structured format
    const functionArgs = parseArguments(functionDef, args);

    // Execute function (pass user_id for handlers that need it)
    let result = await executeFunction(connector.config, functionDef, functionArgs, credentials, user_id);

    // Handle 401 - try to refresh token (OAuth only)
    if (!result.success && result.status_code === 401) {
      const oauth2 = connector.config.security_schemes?.oauth2;
      if (oauth2 && (credentials as OAuth2Credentials)?.refresh_token) {
        console.log("[Execute] Token expired, attempting refresh...");
        const newCredentials = await refreshToken(user_id, app_id);

        if (newCredentials) {
          credentials = newCredentials;
          result = await executeFunction(connector.config, functionDef, functionArgs, credentials, user_id);
        } else {
          return res.status(401).json({
            success: false,
            error: "Token expired and refresh failed. Please reconnect.",
            action: "oauth_required",
          });
        }
      }
    }

    if (!result.success) {
      return res.status(result.status_code || 400).json({
        success: false,
        error: result.error,
      });
    }

    res.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    console.error("[Execute] Error:", error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Execution failed",
    });
  }
});

function parseArguments(
  functionDef: { parameters: { properties?: Record<string, any> } },
  args: Record<string, unknown>
): FunctionArgs {
  const result: FunctionArgs = {};
  const props = functionDef.parameters.properties || {};

  // Check if args already has structured format (header, query, path, body)
  if (args.header || args.query || args.path || args.body) {
    return args as FunctionArgs;
  }

  // Map flat args to structured format based on function definition
  for (const [key, value] of Object.entries(args)) {
    if (props.header?.properties?.[key]) {
      result.header = result.header || {};
      result.header[key] = value;
    } else if (props.query?.properties?.[key]) {
      result.query = result.query || {};
      result.query[key] = value;
    } else if (props.path?.properties?.[key]) {
      result.path = result.path || {};
      result.path[key] = value;
    } else if (props.body?.properties?.[key]) {
      result.body = result.body || {};
      result.body[key] = value;
    } else {
      // Default to top-level for connector functions
      result[key] = value;
    }
  }

  return result;
}

export default router;
