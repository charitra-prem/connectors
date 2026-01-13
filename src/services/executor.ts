import type {
  AppConfig,
  Credentials,
  ExecutionResult,
  FunctionArgs,
  FunctionDefinition,
  OAuth2Credentials,
  ResponseTransform,
} from "../types";
import { getAuthHandler } from "./auth-handlers";

export async function executeFunction(
  appConfig: AppConfig,
  functionDef: FunctionDefinition,
  args: FunctionArgs,
  credentials: Credentials,
  userId?: string
): Promise<ExecutionResult> {
  if (functionDef.protocol === "connector") {
    return executeConnectorFunction(appConfig, functionDef, args, credentials, userId);
  }
  if (functionDef.protocol === "rest_batch") {
    return executeRestBatchFunction(appConfig, functionDef, args, credentials);
  }
  return executeRestFunction(appConfig, functionDef, args, credentials);
}

const executeRestFunction = async (
  appConfig: AppConfig,
  functionDef: FunctionDefinition,
  args: FunctionArgs,
  credentials: Credentials
): Promise<ExecutionResult> => {
  const { method, path, server_url } = functionDef.protocol_data;

  if (!method || !path || !server_url) {
    return {
      success: false,
      error: "Invalid REST protocol_data: missing method, path, or server_url",
    };
  }

  try {
    let finalPath = path;
    if (args.path) {
      for (const [key, value] of Object.entries(args.path)) {
        finalPath = finalPath.replace(`{${key}}`, String(value));
      }
    }

    const baseUrl = server_url.endsWith("/") ? server_url.slice(0, -1) : server_url;
    const pathPart = finalPath.startsWith("/") ? finalPath : `/${finalPath}`;
    const url = new URL(baseUrl + pathPart);

    if (args.query) {
      for (const [key, value] of Object.entries(args.query)) {
        if (value === undefined || value === null) continue;
        if (Array.isArray(value)) {
          for (const item of value) url.searchParams.append(key, String(item));
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (args.header) {
      for (const [key, value] of Object.entries(args.header)) {
        if (value !== undefined && value !== null) headers[key] = String(value);
      }
    }

    injectCredentials(appConfig, credentials, url, headers);

    const body =
      args.body && Object.keys(args.body).length > 0 ? JSON.stringify(args.body) : undefined;

    console.log("[Executor] REST call:", method, url.pathname);

    const response = await fetch(url.toString(), { method, headers, body });
    let data = await parseResponse(response);

    if (functionDef.response_transform) {
      data = applyRestResponseTransform(data, functionDef.response_transform);
    }

    return {
      success: response.ok,
      data,
      status_code: response.status,
      error: response.ok ? undefined : `HTTP ${response.status}`,
    };
  } catch (error) {
    console.error("[Executor] REST execution failed:", error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
};

const executeRestBatchFunction = async (
  appConfig: AppConfig,
  functionDef: FunctionDefinition,
  args: FunctionArgs,
  credentials: Credentials
): Promise<ExecutionResult> => {
  const {
    method,
    path,
    server_url,
    batch_parameter,
    path_parameter,
    query_parameter = false,
    max_batch_size = 100,
  } = functionDef.protocol_data;

  if (!method || !path || !server_url || !batch_parameter || !path_parameter) {
    return {
      success: false,
      error: "Invalid rest_batch protocol_data",
    };
  }

  const batchItems = args[batch_parameter];
  if (!batchItems || !Array.isArray(batchItems) || batchItems.length === 0) {
    return {
      success: false,
      error: `Missing required field: ${batch_parameter} (array)`,
    };
  }

  if (batchItems.length > max_batch_size) {
    return {
      success: false,
      error: `Maximum ${max_batch_size} items allowed per batch request`,
    };
  }

  try {
    const baseUrl = server_url.endsWith("/") ? server_url.slice(0, -1) : server_url;
    const baseHeaders: Record<string, string> = { "Content-Type": "application/json" };

    if (args.header) {
      for (const [key, value] of Object.entries(args.header)) {
        if (value !== undefined && value !== null) baseHeaders[key] = String(value);
      }
    }

    const dummyUrl = new URL(baseUrl);
    injectCredentials(appConfig, credentials, dummyUrl, baseHeaders);

    console.log("[Executor] REST batch call:", method, path, "items:", batchItems.length);

    const fetchPromises = batchItems.map(async (item) => {
      let itemPath = path;

      if (!query_parameter) {
        itemPath = path.replace(`{${path_parameter}}`, String(item));
      }

      if (args.path) {
        for (const [key, value] of Object.entries(args.path)) {
          if (key !== path_parameter) {
            itemPath = itemPath.replace(`{${key}}`, String(value));
          }
        }
      }

      const pathPart = itemPath.startsWith("/") ? itemPath : `/${itemPath}`;
      const url = new URL(baseUrl + pathPart);

      if (args.query) {
        for (const [key, value] of Object.entries(args.query)) {
          if (value === undefined || value === null) continue;
          if (Array.isArray(value)) {
            for (const v of value) url.searchParams.append(key, String(v));
          } else {
            url.searchParams.set(key, String(value));
          }
        }
      }

      if (query_parameter) {
        url.searchParams.set(path_parameter, String(item));
      }

      const response = await fetch(url.toString(), { method, headers: baseHeaders });

      if (!response.ok) {
        return { id: item, error: `HTTP ${response.status}`, data: null };
      }

      const data = await parseResponse(response);
      return { id: item, error: null, data };
    });

    const results = await Promise.all(fetchPromises);

    let items = results.filter((r) => r.data !== null).map((r) => r.data);

    if (functionDef.response_transform) {
      items = items.map((item) => applyResponseTransform(item, functionDef.response_transform!));
    }

    const errors = results
      .filter((r) => r.error !== null)
      .map((r) => ({ id: r.id, error: r.error }));

    const all401 = errors.length > 0 && errors.every((e) => e.error === "HTTP 401");
    if (all401) {
      return {
        success: false,
        error: "Authentication expired. Please reconnect your account.",
        status_code: 401,
      };
    }

    return {
      success: items.length > 0,
      data: {
        _summary: `Successfully fetched ${items.length}/${batchItems.length} items.`,
        total_requested: batchItems.length,
        total_fetched: items.length,
        errors: errors.length > 0 ? errors : undefined,
        items,
      },
      status_code: errors.some((e) => e.error?.includes("401")) ? 401 : 200,
    };
  } catch (error) {
    console.error("[Executor] REST batch execution failed:", error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
};

const executeConnectorFunction = async (
  appConfig: AppConfig,
  functionDef: FunctionDefinition,
  args: FunctionArgs,
  credentials: Credentials,
  userId?: string
): Promise<ExecutionResult> => {
  const connectorName = appConfig.name.toUpperCase();
  const functionName = functionDef.name;

  console.log("[Executor] Connector function:", connectorName, functionName);

  // Handle Gmail's special connector functions (send/reply)
  if (connectorName === "GMAIL") {
    if (!credentials || !("access_token" in credentials)) {
      return { success: false, error: "Gmail requires OAuth2 credentials" };
    }

    switch (functionName) {
      case "GMAIL__SEND_EMAIL":
        return gmailSendEmail(args, credentials);
      case "GMAIL__REPLY_EMAIL":
        return gmailReplyEmail(args, credentials);
      default:
        return { success: false, error: `Unknown Gmail connector function: ${functionName}` };
    }
  }

  // Generic handler lookup for other connectors
  const schemes = appConfig.security_schemes;
  for (const [schemeType, schemeConfig] of Object.entries(schemes)) {
    const handler = getAuthHandler(schemeType);
    if (handler) {
      if (!userId) {
        return { success: false, error: "User ID required" };
      }
      return handler.execute(
        userId,
        appConfig.name.toLowerCase(),
        functionName,
        args as Record<string, unknown>,
        credentials,
        schemeConfig
      );
    }
  }

  return { success: false, error: `No handler found for connector: ${connectorName}` };
};

// Gmail helper functions
const gmailSendEmail = async (
  args: FunctionArgs,
  credentials: OAuth2Credentials
): Promise<ExecutionResult> => {
  const { sender = "me", recipient, body, subject, cc, bcc } = args as Record<string, unknown>;

  if (!recipient || !body) {
    return { success: false, error: "Missing required fields: recipient, body" };
  }

  const mimeMessage = buildMimeMessage(
    String(recipient),
    String(body),
    subject ? String(subject) : undefined,
    cc as string[] | undefined,
    bcc as string[] | undefined
  );

  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${sender}/messages/send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: mimeMessage }),
    }
  );

  const data = await response.json();
  if (!response.ok) {
    return {
      success: false,
      error: (data as any).error?.message || "Failed to send email",
      status_code: response.status,
    };
  }

  return { success: true, data: { message_id: (data as any).id }, status_code: response.status };
};

const gmailReplyEmail = async (
  args: FunctionArgs,
  credentials: OAuth2Credentials
): Promise<ExecutionResult> => {
  const {
    sender = "me",
    thread_id,
    message_id,
    recipient,
    body,
    subject,
    cc,
  } = args as Record<string, unknown>;

  if (!thread_id || !recipient || !body) {
    return { success: false, error: "Missing required fields: thread_id, recipient, body" };
  }

  const mimeMessage = buildReplyMimeMessage(
    String(recipient),
    String(body),
    subject ? String(subject) : undefined,
    message_id ? String(message_id) : undefined,
    cc as string[] | undefined
  );

  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/${sender}/messages/send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: mimeMessage, threadId: thread_id }),
    }
  );

  const data = await response.json();
  if (!response.ok) {
    return {
      success: false,
      error: (data as any).error?.message || "Failed to send reply",
      status_code: response.status,
    };
  }

  return {
    success: true,
    data: { message_id: (data as any).id, thread_id: (data as any).threadId },
    status_code: response.status,
  };
};

const buildMimeMessage = (
  to: string,
  body: string,
  subject?: string,
  cc?: string[],
  bcc?: string[]
): string => {
  const lines: string[] = [];
  lines.push(`To: ${to}`);
  if (subject) lines.push(`Subject: ${subject}`);
  if (cc?.length) lines.push(`Cc: ${cc.join(", ")}`);
  if (bcc?.length) lines.push(`Bcc: ${bcc.join(", ")}`);
  lines.push("Content-Type: text/plain; charset=utf-8");
  lines.push("");
  lines.push(body);

  return Buffer.from(lines.join("\r\n")).toString("base64url");
};

const buildReplyMimeMessage = (
  to: string,
  body: string,
  subject?: string,
  inReplyTo?: string,
  cc?: string[]
): string => {
  const lines: string[] = [];
  lines.push(`To: ${to}`);
  if (subject) lines.push(`Subject: ${subject}`);
  if (cc?.length) lines.push(`Cc: ${cc.join(", ")}`);
  if (inReplyTo) {
    lines.push(`In-Reply-To: ${inReplyTo}`);
    lines.push(`References: ${inReplyTo}`);
  }
  lines.push("Content-Type: text/plain; charset=utf-8");
  lines.push("");
  lines.push(body);

  return Buffer.from(lines.join("\r\n")).toString("base64url");
};

const injectCredentials = (
  appConfig: AppConfig,
  credentials: Credentials,
  url: URL,
  headers: Record<string, string>
): void => {
  if (!credentials) return;

  const { oauth2, api_key } = appConfig.security_schemes;

  if (oauth2) {
    let token = (credentials as any).access_token;
    if ((credentials as any).authed_user?.access_token) {
      token = (credentials as any).authed_user.access_token;
    }
    if (token) {
      headers[oauth2.name] = oauth2.prefix ? `${oauth2.prefix} ${token}` : token;
    }
  } else if (api_key && "api_key" in credentials) {
    const key = credentials.api_key;
    const value = api_key.prefix ? `${api_key.prefix} ${key}` : key;
    if (api_key.location === "header") {
      headers[api_key.name] = value;
    } else if (api_key.location === "query") {
      url.searchParams.set(api_key.name, value);
    } else if (api_key.location === "path") {
      // Replace {api_key} placeholder in URL path (used by Telegram Bot API)
      const newHref = url.href.replace("{api_key}", key);
      const newUrl = new URL(newHref);
      url.href = newUrl.href;
    }
  }
};

const parseResponse = async (response: Response): Promise<unknown> => {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  if (contentType.includes("text/")) {
    return response.text();
  }
  try {
    return await response.json();
  } catch {
    return response.text();
  }
};

const applyRestResponseTransform = (data: unknown, transform: ResponseTransform): unknown => {
  if (!data || typeof data !== "object") return data;

  const obj = data as Record<string, unknown>;

  if (transform.array_path && transform.extract_fields?.length) {
    const array = getNestedValue(obj, transform.array_path);
    if (Array.isArray(array)) {
      const transformed = array.map((item: any) => {
        const result: Record<string, unknown> = {};
        for (const field of transform.extract_fields!) {
          const value = getNestedValue(item, field);
          if (value !== undefined) {
            const simpleKey = field.includes(".") ? field.split(".").pop()! : field;
            result[simpleKey] = value;
          }
        }
        return result;
      });
      setNestedValue(obj, transform.array_path, transformed);
    }
  }

  return data;
};

const applyResponseTransform = (data: unknown, transform: ResponseTransform): unknown => {
  if (!data || typeof data !== "object") return data;

  const obj = data as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  if (transform.extract_fields?.length) {
    for (const field of transform.extract_fields) {
      const value = getNestedValue(obj, field);
      if (value !== undefined) {
        setNestedValue(result, field, value);
      }
    }
  } else {
    Object.assign(result, obj);
  }

  if (transform.filter_headers?.length) {
    const headers = getNestedValue(obj, "payload.headers") as
      | Array<{ name: string; value: string }>
      | undefined;
    if (Array.isArray(headers)) {
      const filtered: Record<string, string> = {};
      for (const h of headers) {
        if (transform.filter_headers.includes(h.name)) {
          filtered[h.name] = h.value;
        }
      }
      result.headers = filtered;
    }
  }

  if (transform.decode_base64_fields?.length) {
    for (const fieldPath of transform.decode_base64_fields) {
      const base64Value = getNestedValue(obj, fieldPath);
      if (typeof base64Value === "string") {
        try {
          let decoded = Buffer.from(base64Value, "base64url").toString("utf-8");
          if (transform.max_field_length && decoded.length > transform.max_field_length) {
            decoded = decoded.slice(0, transform.max_field_length) + "... [truncated]";
          }
          result.body = decoded;
        } catch {
          result.body = "[Could not decode]";
        }
      }
    }
  }

  if (transform.max_field_length) {
    truncateStrings(result, transform.max_field_length);
  }

  return result;
};

const getNestedValue = (obj: Record<string, unknown>, path: string): unknown => {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
};

const setNestedValue = (obj: Record<string, unknown>, path: string, value: unknown): void => {
  const parts = path.split(".");
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i] as string;
    if (!current[part]) current[part] = {};
    current = current[part] as Record<string, unknown>;
  }
  const lastPart = parts[parts.length - 1] as string;
  current[lastPart] = value;
};

const truncateStrings = (obj: Record<string, unknown>, maxLength: number): void => {
  for (const key of Object.keys(obj)) {
    const value = obj[key];
    if (typeof value === "string" && value.length > maxLength) {
      obj[key] = value.slice(0, maxLength) + "... [truncated]";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      truncateStrings(value as Record<string, unknown>, maxLength);
    }
  }
};
