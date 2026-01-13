export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ParameterLocation = "header" | "query" | "path" | "body";
export type Protocol = "rest" | "rest_batch" | "connector";

export interface OAuth2Scheme {
  location: "header";
  name: string;
  prefix: string;
  client_id: string;
  client_secret: string;
  scope: string;
  scope_parameter?: string; // Parameter name for scope (default: "scope", use "user_scope" for Slack)
  authorize_url: string;
  access_token_url: string;
  refresh_token_url?: string;
  token_endpoint_auth_method?: string;
}

export interface ApiKeyScheme {
  location: ParameterLocation;
  name: string;
  prefix: string | null;
}

export interface AppConfig {
  name: string;
  display_name: string;
  display_description?: string;
  description: string;
  provider: string;
  security_schemes: {
    oauth2?: OAuth2Scheme;
    api_key?: ApiKeyScheme;
  };
  active?: boolean;
}

export interface ParameterSchema {
  type: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  items?: ParameterSchema;
  properties?: Record<string, ParameterSchema>;
  required?: string[];
}

export interface FunctionParameters {
  type: "object";
  properties?: {
    header?: ParameterSchema;
    query?: ParameterSchema;
    path?: ParameterSchema;
    body?: ParameterSchema;
  } & Record<string, ParameterSchema>;
  required?: string[];
}

export interface ResponseTransform {
  array_path?: string;
  extract_fields?: string[];
  filter_headers?: string[];
  decode_base64_fields?: string[];
  max_field_length?: number;
}

export interface FunctionDefinition {
  name: string;
  description: string;
  active?: boolean;
  protocol: Protocol;
  protocol_data: {
    method?: HttpMethod;
    path?: string;
    server_url?: string;
    batch_parameter?: string;
    path_parameter?: string;
    query_parameter?: boolean;
    max_batch_size?: number;
  };
  parameters: FunctionParameters;
  response_transform?: ResponseTransform;
}

export interface OAuth2Credentials {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  authed_user?: {
    id: string;
    access_token: string;
    scope?: string;
  };
  team?: {
    id: string;
    name: string;
  };
}

export interface ApiKeyCredentials {
  api_key: string;
}

export type Credentials = OAuth2Credentials | ApiKeyCredentials | null;

export interface FunctionArgs {
  header?: Record<string, unknown>;
  query?: Record<string, unknown>;
  path?: Record<string, unknown>;
  body?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ExecutionResult {
  success: boolean;
  data?: unknown;
  error?: string;
  status_code?: number;
}

export interface ConnectorDefinition {
  app_id: string;
  config: AppConfig;
  functions: FunctionDefinition[];
}

export interface PendingAuth {
  state: string;
  user_id: string;
  app_id: string;
  client_type: "web" | "cli" | "cli-manual";
  redirect_uri?: string;
  created_at: number;
  expires_at: number;
}

export interface StoredCredential {
  user_id: string;
  app_id: string;
  credentials: Credentials;
  created_at: number;
  updated_at: number;
}
