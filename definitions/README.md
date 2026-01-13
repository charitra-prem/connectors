# Connector Definitions

This directory contains connector definitions that can be loaded dynamically without code changes.

## Structure

Each connector is a subdirectory containing:

```
<connector-name>/
├── app.json        # App configuration and OAuth settings
└── functions.json  # Available functions/endpoints
```

## Adding a New Connector

1. Create a new directory: `definitions/<your-connector>/`
2. Create `app.json` with OAuth/API key configuration
3. Create `functions.json` with available functions
4. Add required environment variables (see below)
5. Restart the server

## app.json Format

```json
{
  "name": "CONNECTOR_NAME",
  "display_name": "Human Readable Name",
  "display_description": "Short description for UI",
  "description": "Detailed description for LLM context",
  "provider": "Provider Company",
  "security_schemes": {
    "oauth2": {
      "location": "header",
      "name": "Authorization",
      "prefix": "Bearer",
      "client_id": "{{ CLIENT_ID_VAR }}",
      "client_secret": "{{ CLIENT_SECRET_VAR }}",
      "scope": "space-separated scopes",
      "scope_parameter": "scope",
      "authorize_url": "https://provider.com/oauth/authorize",
      "access_token_url": "https://provider.com/oauth/token",
      "refresh_token_url": "https://provider.com/oauth/token"
    }
  },
  "active": true
}
```

### Mustache Variables

Use `{{ VARIABLE_NAME }}` for secrets. These are loaded from environment variables with the `CONNECTOR_` prefix:
- `{{ GOOGLE_CLIENT_ID }}` → `CONNECTOR_GOOGLE_CLIENT_ID`
- `{{ SLACK_CLIENT_SECRET }}` → `CONNECTOR_SLACK_CLIENT_SECRET`

### OAuth2 Special Cases

- **Slack**: Uses `"scope_parameter": "user_scope"` instead of `"scope"`
- **Google**: Include `?access_type=offline&prompt=consent` in `authorize_url` for refresh tokens

## functions.json Format

```json
[
  {
    "name": "CONNECTOR__FUNCTION_NAME",
    "description": "What this function does",
    "active": true,
    "protocol": "rest",
    "protocol_data": {
      "method": "GET",
      "path": "/api/endpoint",
      "server_url": "https://api.provider.com"
    },
    "parameters": {
      "type": "object",
      "properties": {
        "query": {
          "type": "object",
          "properties": {
            "param1": { "type": "string", "description": "..." }
          },
          "required": ["param1"]
        }
      }
    }
  }
]
```

### Protocols

1. **rest** - Standard REST API call
2. **rest_batch** - Parallel requests for multiple items
3. **connector** - Custom implementation (requires code)

### Protocol: rest_batch

For batch operations:

```json
{
  "protocol": "rest_batch",
  "protocol_data": {
    "method": "GET",
    "path": "/users/{id}",
    "server_url": "https://api.example.com",
    "batch_parameter": "ids",
    "path_parameter": "id",
    "query_parameter": false,
    "max_batch_size": 100
  }
}
```

## Environment Variables

Each connector needs its secrets configured:

```bash
# Gmail/Google
CONNECTOR_GOOGLE_CLIENT_ID=your-client-id
CONNECTOR_GOOGLE_CLIENT_SECRET=your-client-secret

# Slack
CONNECTOR_SLACK_CLIENT_ID=your-client-id
CONNECTOR_SLACK_CLIENT_SECRET=your-client-secret

# Your new connector
CONNECTOR_YOURCONNECTOR_CLIENT_ID=...
CONNECTOR_YOURCONNECTOR_CLIENT_SECRET=...
```

## Testing a New Connector

```bash
# Start the server
bun run dev

# List connectors (should show your new one)
curl http://localhost:3005/connectors

# Initiate OAuth
curl -X POST http://localhost:3005/oauth/initiate \
  -H "Content-Type: application/json" \
  -d '{"app_id": "your-connector", "user_id": "test-user", "client_type": "cli"}'

# Open the authorizeUrl in your browser, complete OAuth

# Execute a function
curl -X POST http://localhost:3005/execute \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "test-user",
    "app_id": "your-connector",
    "function_name": "YOUR_CONNECTOR__FUNCTION_NAME",
    "arguments": { "param1": "value1" }
  }'
```
