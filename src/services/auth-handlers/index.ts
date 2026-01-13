/**
 * Generic Auth Handler Interface
 *
 * Each auth type (oauth2, api_key, mtproto, etc.) implements this interface.
 * Connectors specify their auth type in app.json, and the appropriate handler is used.
 */

export interface AuthHandler {
  /** Auth type identifier (matches security_schemes key) */
  type: string;

  /** Check if user has valid credentials/session */
  hasCredentials(userId: string, appId: string, config: any): Promise<boolean>;

  /** Interactive login flow (for CLI) - returns credentials to store */
  login(userId: string, appId: string, config: any): Promise<{ success: boolean; credentials?: any; error?: string }>;

  /** Execute a function with stored credentials */
  execute(
    userId: string,
    appId: string,
    functionName: string,
    args: Record<string, unknown>,
    credentials: any,
    config: any
  ): Promise<{ success: boolean; data?: unknown; error?: string; status_code?: number }>;

  /** Logout / clear credentials */
  logout(userId: string, appId: string): Promise<boolean>;
}

// Registry of auth handlers
const handlers = new Map<string, AuthHandler>();

export function registerAuthHandler(handler: AuthHandler): void {
  handlers.set(handler.type, handler);
  console.log(`[AuthHandlers] Registered: ${handler.type}`);
}

export function getAuthHandler(type: string): AuthHandler | undefined {
  return handlers.get(type);
}

export function listAuthHandlers(): string[] {
  return Array.from(handlers.keys());
}

// Initialize handlers - must be called after this module is fully loaded
export function initAuthHandlers(): void {
  // Import handlers to trigger registration
  require("./oauth2");
  require("./api-key");
  require("./mtproto");
}
