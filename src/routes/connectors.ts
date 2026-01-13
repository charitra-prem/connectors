import { Router } from "express";
import { connectorLoader } from "../services/loader";

const router = Router();

// GET /connectors - List all available connectors
router.get("/", async (req, res) => {
  try {
    const connectors = connectorLoader.listConnectors();

    res.json({
      success: true,
      count: connectors.length,
      connectors,
    });
  } catch (error) {
    console.error("[Connectors] List error:", error);
    res.status(500).json({ error: "Failed to list connectors" });
  }
});

// GET /connectors/:app_id - Get connector details
router.get("/:app_id", async (req, res) => {
  try {
    const { app_id } = req.params;
    const connector = connectorLoader.get(app_id);

    if (!connector) {
      return res.status(404).json({
        success: false,
        error: `Connector not found: ${app_id}`,
      });
    }

    // Determine auth type from security schemes
    const schemes = connector.config.security_schemes || {};
    const authType = Object.keys(schemes)[0] || "none";

    res.json({
      success: true,
      connector: {
        app_id: connector.app_id,
        display_name: connector.config.display_name,
        description: connector.config.display_description || connector.config.description,
        provider: connector.config.provider,
        auth_type: authType,
        security_schemes: schemes,
        functions: connector.functions.map((f) => ({
          name: f.name,
          description: f.description,
          parameters: f.parameters,
        })),
      },
    });
  } catch (error) {
    console.error("[Connectors] Get error:", error);
    res.status(500).json({ error: "Failed to get connector" });
  }
});

// GET /connectors/:app_id/functions/:function_name - Get function details
router.get("/:app_id/functions/:function_name", async (req, res) => {
  try {
    const { app_id, function_name } = req.params;
    const functionDef = connectorLoader.getFunction(app_id, function_name);

    if (!functionDef) {
      return res.status(404).json({
        success: false,
        error: `Function not found: ${function_name}`,
      });
    }

    res.json({
      success: true,
      function: {
        name: functionDef.name,
        description: functionDef.description,
        protocol: functionDef.protocol,
        parameters: functionDef.parameters,
      },
    });
  } catch (error) {
    console.error("[Connectors] Get function error:", error);
    res.status(500).json({ error: "Failed to get function" });
  }
});

export default router;
