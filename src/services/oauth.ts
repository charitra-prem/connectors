import { config } from "../config/env";
import { generateState } from "../utils/crypto";
import { connectorLoader } from "./loader";
import { storage } from "./storage";
import type { OAuth2Credentials, OAuth2Scheme, PendingAuth } from "../types";

export interface InitiateResult {
  authorizeUrl: string;
  state: string;
}

export async function initiateOAuth(
  userId: string,
  appId: string,
  clientType: "web" | "cli" | "cli-manual",
  redirectUri?: string
): Promise<InitiateResult> {
  const connector = connectorLoader.get(appId);
  if (!connector) {
    throw new Error(`Connector not found: ${appId}`);
  }

  const oauth2 = connector.config.security_schemes?.oauth2;
  if (!oauth2) {
    throw new Error(`Connector ${appId} does not support OAuth2`);
  }

  const state = generateState();
  const authorizeUrl = buildAuthorizeUrl(oauth2, state);

  // Save pending auth
  const pendingAuth: PendingAuth = {
    state,
    user_id: userId,
    app_id: appId,
    client_type: clientType,
    redirect_uri: redirectUri,
    created_at: Date.now(),
    expires_at: Date.now() + 5 * 60 * 1000, // 5 minutes
  };
  await storage.savePendingAuth(pendingAuth);

  return { authorizeUrl, state };
}

function buildAuthorizeUrl(oauth2: OAuth2Scheme, state: string): string {
  const url = new URL(oauth2.authorize_url);

  url.searchParams.set("client_id", oauth2.client_id);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);

  // Handle scope parameter name (Slack uses "user_scope")
  const scopeParam = oauth2.scope_parameter || "scope";
  url.searchParams.set(scopeParam, oauth2.scope);

  return url.toString();
}

export async function exchangeCode(
  code: string,
  state: string
): Promise<{ credentials: OAuth2Credentials; pendingAuth: PendingAuth }> {
  // Validate state
  const pendingAuth = await storage.getPendingAuth(state);
  if (!pendingAuth) {
    throw new Error("Invalid or expired state");
  }

  const connector = connectorLoader.get(pendingAuth.app_id);
  if (!connector) {
    throw new Error(`Connector not found: ${pendingAuth.app_id}`);
  }

  const oauth2 = connector.config.security_schemes?.oauth2;
  if (!oauth2) {
    throw new Error(`Connector ${pendingAuth.app_id} does not support OAuth2`);
  }

  // Exchange code for tokens
  const tokenUrl = oauth2.access_token_url;
  const body = new URLSearchParams({
    code,
    client_id: oauth2.client_id,
    client_secret: oauth2.client_secret,
    redirect_uri: config.callbackUrl,
    grant_type: "authorization_code",
  });

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("[OAuth] Token exchange failed:", response.status, errorText);
    throw new Error(`Token exchange failed: ${response.status}`);
  }

  const credentials = (await response.json()) as OAuth2Credentials;

  // Save credentials
  await storage.saveCredentials(pendingAuth.user_id, pendingAuth.app_id, credentials);

  // Cleanup pending auth
  await storage.deletePendingAuth(state);

  return { credentials, pendingAuth };
}

export async function refreshToken(
  userId: string,
  appId: string
): Promise<OAuth2Credentials | null> {
  const connector = connectorLoader.get(appId);
  if (!connector) {
    throw new Error(`Connector not found: ${appId}`);
  }

  const oauth2 = connector.config.security_schemes?.oauth2;
  if (!oauth2 || !oauth2.refresh_token_url) {
    return null;
  }

  const credentials = (await storage.getCredentials(userId, appId)) as OAuth2Credentials | null;
  if (!credentials?.refresh_token) {
    return null;
  }

  const body = new URLSearchParams({
    refresh_token: credentials.refresh_token,
    client_id: oauth2.client_id,
    client_secret: oauth2.client_secret,
    grant_type: "refresh_token",
  });

  const response = await fetch(oauth2.refresh_token_url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    console.error("[OAuth] Token refresh failed:", response.status);
    return null;
  }

  const newCredentials = (await response.json()) as OAuth2Credentials;

  // Preserve refresh token if not returned
  if (!newCredentials.refresh_token && credentials.refresh_token) {
    newCredentials.refresh_token = credentials.refresh_token;
  }

  // Save updated credentials
  await storage.saveCredentials(userId, appId, newCredentials);

  return newCredentials;
}
