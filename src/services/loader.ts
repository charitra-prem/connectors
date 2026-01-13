import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Mustache from "mustache";

import { config } from "../config/env";
import type { AppConfig, ConnectorDefinition, FunctionDefinition } from "../types";

const CONNECTOR_ENV_PREFIX = "CONNECTOR_";

// Custom Mustache context that throws on missing values
class StrictMustacheContext extends Mustache.Context {
  private throwOnMissing: boolean;

  constructor(view: any, parentContext?: Mustache.Context, throwOnMissing = true) {
    super(view, parentContext);
    this.throwOnMissing = throwOnMissing;
  }

  override lookup(name: string) {
    const val = super.lookup(name);
    if (val === undefined && this.throwOnMissing) {
      const e = new Error(`Missing template variable: ${name}`);
      e.name = "ERR_MISSING_RENDER_VAL";
      throw e;
    }
    return val;
  }
}

class ConnectorLoader {
  private cache = new Map<string, ConnectorDefinition>();
  private secrets: Record<string, string> = {};
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.parseSecretsFromEnv();
    await this.loadAll();
    this.initialized = true;
  }

  private parseSecretsFromEnv(): void {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith(CONNECTOR_ENV_PREFIX)) {
        const secretName = key.substring(CONNECTOR_ENV_PREFIX.length);
        this.secrets[secretName] = process.env[key] || "";
      }
    }
    console.log("[Loader] Parsed connector secrets:", Object.keys(this.secrets));
  }

  private async loadAll(): Promise<ConnectorDefinition[]> {
    const definitionsDir = config.definitionsDir;

    if (!existsSync(definitionsDir)) {
      console.warn("[Loader] Definitions directory not found:", definitionsDir);
      return [];
    }

    const entries = readdirSync(definitionsDir, { withFileTypes: true });
    const connectors: ConnectorDefinition[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const connector = await this.loadConnector(entry.name);
      if (connector) connectors.push(connector);
    }

    console.log("[Loader] Loaded connectors:", connectors.map((c) => c.app_id));
    return connectors;
  }

  private async loadConnector(appId: string): Promise<ConnectorDefinition | null> {
    const connectorDir = path.join(config.definitionsDir, appId);
    const appPath = path.join(connectorDir, "app.json");
    const functionsPath = path.join(connectorDir, "functions.json");

    if (!existsSync(appPath) || !existsSync(functionsPath)) {
      console.warn("[Loader] Incomplete connector definition:", appId);
      return null;
    }

    try {
      const mustacheCtx = new StrictMustacheContext(this.secrets, undefined, true);
      const configJson = Mustache.render(readFileSync(appPath, "utf8"), mustacheCtx);
      const appConfig: AppConfig = JSON.parse(configJson);

      const allFunctions: FunctionDefinition[] = JSON.parse(readFileSync(functionsPath, "utf8"));
      const functions = allFunctions.filter((f) => f.active !== false);

      const connector: ConnectorDefinition = { app_id: appId, config: appConfig, functions };
      this.cache.set(appId, connector);
      return connector;
    } catch (error) {
      console.error("[Loader] Failed to load connector:", appId, error);
      return null;
    }
  }

  get(appId: string): ConnectorDefinition | undefined {
    return this.cache.get(appId);
  }

  getAll(): ConnectorDefinition[] {
    return Array.from(this.cache.values());
  }

  getFunction(appId: string, functionName: string): FunctionDefinition | undefined {
    return this.cache.get(appId)?.functions.find((f) => f.name === functionName);
  }

  listConnectors(): Array<{
    app_id: string;
    display_name: string;
    description: string;
    functions: string[];
  }> {
    return this.getAll().map((c) => ({
      app_id: c.app_id,
      display_name: c.config.display_name,
      description: c.config.display_description || c.config.description,
      functions: c.functions.map((f) => f.name),
    }));
  }
}

export const connectorLoader = new ConnectorLoader();
