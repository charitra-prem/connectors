/**
 * API Key Auth Handler
 * Simple token/key based authentication
 */

import input from "input";
import { registerAuthHandler, type AuthHandler } from "./index";
import { storage } from "../storage";

const apiKeyHandler: AuthHandler = {
  type: "api_key",

  async hasCredentials(userId: string, appId: string): Promise<boolean> {
    return storage.hasCredentials(userId, appId);
  },

  async login(userId: string, appId: string, config: any) {
    try {
      const description = config.description || "API key";
      const apiKey = await input.text(`🔑 Enter your ${description}: `);

      if (!apiKey || apiKey.trim() === "") {
        return { success: false, error: "API key cannot be empty" };
      }

      // Store the API key
      await storage.saveCredentials(userId, appId, { api_key: apiKey.trim() });

      return { success: true, credentials: { api_key: apiKey.trim() } };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },

  async execute(userId, appId, functionName, args, credentials, config) {
    // API key execution is handled by the main executor with token injection
    return {
      success: false,
      error: "API key execution handled by main executor",
    };
  },

  async logout(userId: string, appId: string): Promise<boolean> {
    return storage.deleteCredentials(userId, appId);
  },
};

registerAuthHandler(apiKeyHandler);
