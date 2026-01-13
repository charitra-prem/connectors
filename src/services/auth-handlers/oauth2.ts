/**
 * OAuth2 Auth Handler
 * Standard OAuth2 flow - redirect to provider, exchange code for tokens
 */

import { registerAuthHandler, type AuthHandler } from "./index";
import { storage } from "../storage";

const oauth2Handler: AuthHandler = {
  type: "oauth2",

  async hasCredentials(userId: string, appId: string): Promise<boolean> {
    return storage.hasCredentials(userId, appId);
  },

  async login(userId: string, appId: string, config: any) {
    // OAuth2 login is handled via the web flow (/oauth/initiate, /oauth/callback)
    // This is just a placeholder - CLI uses the web endpoints
    return {
      success: false,
      error: "OAuth2 login requires web flow. Use: POST /oauth/initiate",
    };
  },

  async execute(userId, appId, functionName, args, credentials, config) {
    // OAuth2 execution is handled by the main executor with token injection
    // This handler is mainly for the interface - actual execution uses executeRestFunction
    return {
      success: false,
      error: "OAuth2 execution handled by main executor",
    };
  },

  async logout(userId: string, appId: string): Promise<boolean> {
    return storage.deleteCredentials(userId, appId);
  },
};

registerAuthHandler(oauth2Handler);
