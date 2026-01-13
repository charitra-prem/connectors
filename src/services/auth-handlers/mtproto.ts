/**
 * MTProto Auth Handler
 * Telegram user authentication using gramjs
 */

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import input from "input";
import { registerAuthHandler, type AuthHandler } from "./index";
import { storage } from "../storage";

// Active client connections
const clients = new Map<string, TelegramClient>();

function getClientKey(userId: string, appId: string): string {
  return `${userId}:${appId}`;
}

async function getClient(
  userId: string,
  appId: string,
  apiId: number,
  apiHash: string
): Promise<TelegramClient | null> {
  const key = getClientKey(userId, appId);

  // Return existing connected client
  const existing = clients.get(key);
  if (existing?.connected) {
    return existing;
  }

  // Load stored session
  const credentials = await storage.getCredentials(userId, appId);
  if (!credentials || !("session" in credentials)) {
    return null;
  }

  // Create client from stored session
  const stringSession = new StringSession(credentials.session as string);
  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.connect();
  clients.set(key, client);

  return client;
}

const mtprotoHandler: AuthHandler = {
  type: "mtproto",

  async hasCredentials(userId: string, appId: string): Promise<boolean> {
    const credentials = await storage.getCredentials(userId, appId);
    return credentials !== null && "session" in credentials;
  },

  async login(userId: string, appId: string, config: any) {
    try {
      const apiId = Number(config.api_id);
      const apiHash = config.api_hash;

      if (!apiId || !apiHash) {
        return {
          success: false,
          error: "Missing TELEGRAM_API_ID or TELEGRAM_API_HASH. Get them from https://my.telegram.org",
        };
      }

      const stringSession = new StringSession("");
      const client = new TelegramClient(stringSession, apiId, apiHash, {
        connectionRetries: 5,
      });

      await client.start({
        phoneNumber: async () => await input.text("📱 Enter your phone number (with country code): "),
        password: async () => await input.text("🔐 Enter your 2FA password (press Enter if none): "),
        phoneCode: async () => await input.text("📨 Enter the code you received: "),
        onError: (err) => console.error("Auth error:", err),
      });

      console.log("\n✅ Successfully logged in to Telegram!");

      // Get user info
      const me = await client.getMe();
      const session = client.session.save() as unknown as string;

      // Store session
      const credentials = {
        session,
        user_id: me.id?.toJSNumber?.() || Number(me.id),
        username: (me as any).username || undefined,
        first_name: (me as any).firstName || undefined,
      };

      await storage.saveCredentials(userId, appId, credentials);

      // Cache the client
      const key = getClientKey(userId, appId);
      clients.set(key, client);

      return { success: true, credentials };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },

  async execute(userId, appId, functionName, args, credentials, config) {
    try {
      const apiId = Number(config.api_id);
      const apiHash = config.api_hash;

      const client = await getClient(userId, appId, apiId, apiHash);
      if (!client) {
        return {
          success: false,
          error: "Not logged in. Run: bun run cli login telegram",
        };
      }

      // Generic Telegram function execution
      switch (functionName) {
        case "TELEGRAM__GET_ME": {
          const me = await client.getMe();
          return {
            success: true,
            data: {
              id: me.id?.toJSNumber?.() || Number(me.id),
              firstName: (me as any).firstName,
              lastName: (me as any).lastName,
              username: (me as any).username,
              phone: (me as any).phone,
            },
          };
        }

        case "TELEGRAM__GET_DIALOGS": {
          const limit = (args.limit as number) || 20;
          const dialogs = await client.getDialogs({ limit });

          return {
            success: true,
            data: {
              count: dialogs.length,
              dialogs: dialogs.map((d) => ({
                id: d.id?.toJSNumber?.() || Number(d.id),
                name: d.name || d.title,
                unreadCount: d.unreadCount,
                isUser: d.isUser,
                isGroup: d.isGroup,
                isChannel: d.isChannel,
              })),
            },
          };
        }

        case "TELEGRAM__GET_MESSAGES": {
          const chatId = args.chat_id as string | number;
          const limit = (args.limit as number) || 20;

          if (!chatId) {
            return { success: false, error: "Missing required field: chat_id" };
          }

          const messages = await client.getMessages(chatId, { limit });

          return {
            success: true,
            data: {
              count: messages.length,
              messages: messages.map((m) => ({
                id: m.id,
                date: m.date,
                message: m.message,
                fromId: m.fromId,
                out: m.out,
              })),
            },
          };
        }

        case "TELEGRAM__SEND_MESSAGE": {
          const chatId = args.chat_id as string | number;
          const message = args.text as string;
          const replyTo = args.reply_to as number | undefined;

          if (!chatId || !message) {
            return { success: false, error: "Missing required fields: chat_id, text" };
          }

          const result = await client.sendMessage(chatId, { message, replyTo });

          return {
            success: true,
            data: {
              id: result.id,
              date: result.date,
              message: result.message,
            },
          };
        }

        case "TELEGRAM__GET_ENTITY": {
          const entity = args.entity as string | number;
          if (!entity) {
            return { success: false, error: "Missing required field: entity" };
          }

          const result = await client.getEntity(entity);
          return {
            success: true,
            data: {
              id: (result as any).id?.toJSNumber?.() || Number((result as any).id),
              className: result.className,
              firstName: (result as any).firstName,
              lastName: (result as any).lastName,
              username: (result as any).username,
              title: (result as any).title,
            },
          };
        }

        case "TELEGRAM__SEARCH_MESSAGES": {
          const chatId = args.chat_id as string | number;
          const query = args.query as string;
          const limit = (args.limit as number) || 20;

          if (!query) {
            return { success: false, error: "Missing required field: query" };
          }

          const messages = await client.getMessages(chatId || "me", { search: query, limit });

          return {
            success: true,
            data: {
              count: messages.length,
              messages: messages.map((m) => ({
                id: m.id,
                date: m.date,
                message: m.message,
                chatId: m.chatId,
              })),
            },
          };
        }

        case "TELEGRAM__FORWARD_MESSAGES": {
          const fromChat = args.from_chat_id as string | number;
          const toChat = args.to_chat_id as string | number;
          const messageIds = args.message_ids as number[];

          if (!fromChat || !toChat || !messageIds?.length) {
            return { success: false, error: "Missing required fields: from_chat_id, to_chat_id, message_ids" };
          }

          const result = await client.forwardMessages(toChat, { messages: messageIds, fromPeer: fromChat });
          return { success: true, data: { forwarded: Array.isArray(result) ? result.length : 1 } };
        }

        case "TELEGRAM__DELETE_MESSAGES": {
          const chatId = args.chat_id as string | number;
          const messageIds = args.message_ids as number[];

          if (!chatId || !messageIds?.length) {
            return { success: false, error: "Missing required fields: chat_id, message_ids" };
          }

          await client.deleteMessages(chatId, messageIds, { revoke: true });
          return { success: true, data: { deleted: messageIds.length } };
        }

        default:
          return { success: false, error: `Unknown function: ${functionName}` };
      }
    } catch (error) {
      console.error("[MTProto] Execution error:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },

  async logout(userId: string, appId: string): Promise<boolean> {
    const key = getClientKey(userId, appId);
    const client = clients.get(key);

    if (client) {
      try {
        await client.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      clients.delete(key);
    }

    return storage.deleteCredentials(userId, appId);
  },
};

registerAuthHandler(mtprotoHandler);
