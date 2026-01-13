# pcci-connector-bmm

Standalone Connector API for PCCI - handles OAuth flows, credential management, and connector function execution independently of the frontend.

## Features

- **Backend OAuth Flow**: Handles OAuth callbacks server-side (no frontend dependency)
- **CLI Tool**: Connect and execute functions from the terminal
- **Dynamic Connectors**: Add new connectors via JSON files (no code changes)
- **Encrypted Storage**: Credentials stored with XChaCha20-Poly1305 encryption
- **Token Refresh**: Automatic token refresh on 401 errors

## Quick Start

```bash
# Install dependencies
bun install

# Copy environment file and configure
cp .env.example .env

# Start the server
bun run dev

# In another terminal, use the CLI
bun run cli list
bun run cli login gmail
bun run cli exec gmail GMAIL__MESSAGES_LIST
```

## Environment Variables

```bash
# Required
PORT=3005
CALLBACK_BASE_URL=http://localhost:3005

# Optional (for encrypted storage)
STORAGE_ENCRYPTION_KEY=<64-char-hex>  # Generate: openssl rand -hex 32

# Connector secrets
CONNECTOR_GOOGLE_CLIENT_ID=...
CONNECTOR_GOOGLE_CLIENT_SECRET=...
CONNECTOR_SLACK_CLIENT_ID=...
CONNECTOR_SLACK_CLIENT_SECRET=...
CONNECTOR_TELEGRAM_API_ID=...      # from my.telegram.org
CONNECTOR_TELEGRAM_API_HASH=...
```

## HTTPS Callback (Cloudflare Tunnel)

Slack and many OAuth providers require HTTPS for callbacks. This project is configured to use Cloudflare Tunnels.

**Tunnel URL:** `https://connector-api.local-pcci.org`

### Starting the Service

```bash
# Terminal 1: Start Cloudflare Tunnel
bun run tunnel

# Terminal 2: Start the server
bun run dev
```

### Alternative: ngrok

If you prefer ngrok:

```bash
# Terminal 1: Start ngrok
ngrok http 3005

# Update .env with ngrok URL
CALLBACK_BASE_URL=https://xxx.ngrok.io

# Terminal 2: Start server
bun run dev
```

## API Endpoints

**Base URLs:**
- Local: `http://localhost:3005`
- Cloudflare: `https://connector-api.local-pcci.org`

### Connectors

```
GET  /connectors              # List available connectors
GET  /connectors/:app_id      # Get connector details
```

### OAuth

```
POST /oauth/initiate          # Start OAuth flow
GET  /oauth/callback          # OAuth provider redirect (handled automatically)
POST /oauth/status            # Check if connected
```

### Credentials

```
GET    /credentials           # List connected services
GET    /credentials/:app_id   # Check specific connection
DELETE /credentials/:app_id   # Disconnect
POST   /credentials/:app_id/refresh  # Force token refresh
```

### Execute

```
POST /execute                 # Execute a connector function
```

## CLI Commands

```bash
# List available connectors
bun run cli list

# Connect to a service
bun run cli login gmail
bun run cli login slack
bun run cli login telegram  # Phone + code verification

# Check connection status
bun run cli status

# Execute functions
# Gmail
bun run cli exec gmail GMAIL__MESSAGES_LIST --arg maxResults=5
bun run cli exec gmail GMAIL__MESSAGES_LIST --arg q="after:2025/01/06"

# Slack
bun run cli exec slack SLACK__CONVERSATIONS_LIST
bun run cli exec slack SLACK__CHAT_POST_MESSAGE --arg channel=C123 --arg text="Hello!"

# Telegram
bun run cli exec telegram TELEGRAM__GET_DIALOGS --arg limit=10
bun run cli exec telegram TELEGRAM__GET_MESSAGES --arg chat_id=123456 --arg limit=20
bun run cli exec telegram TELEGRAM__SEND_MESSAGE --arg chat_id=123456 --arg text="Hello!"

# Disconnect
bun run cli logout gmail
```

## LLM Integration Examples

### OpenAI (TypeScript)

```bash
OPENAI_API_KEY=sk-xxx bun run example
# Or with Cloudflare URL:
CONNECTOR_API=https://connector-api.local-pcci.org bun run example
```

### OpenAI (Python)

```bash
pip install openai requests
OPENAI_API_KEY=sk-xxx python examples/openai_example.py
```

See `examples/` and `docs/API.md` for complete documentation.

## Adding New Connectors

1. Create `definitions/<connector-name>/app.json`:

```json
{
  "name": "MY_CONNECTOR",
  "display_name": "My Connector",
  "security_schemes": {
    "oauth2": {
      "client_id": "{{ MY_CONNECTOR_CLIENT_ID }}",
      "client_secret": "{{ MY_CONNECTOR_CLIENT_SECRET }}",
      "scope": "read write",
      "authorize_url": "https://provider.com/oauth/authorize",
      "access_token_url": "https://provider.com/oauth/token"
    }
  }
}
```

2. Create `definitions/<connector-name>/functions.json` with available functions

3. Add environment variables:
```bash
CONNECTOR_MY_CONNECTOR_CLIENT_ID=...
CONNECTOR_MY_CONNECTOR_CLIENT_SECRET=...
```

4. Restart the server

See `definitions/README.md` for detailed documentation.

## Architecture

```
pcci-connector-bmm/
├── src/
│   ├── index.ts              # Express server
│   ├── config/env.ts         # Environment config
│   ├── routes/               # API routes
│   │   ├── oauth.ts          # OAuth initiate/callback
│   │   ├── credentials.ts    # Credential CRUD
│   │   ├── execute.ts        # Function execution
│   │   └── connectors.ts     # List connectors
│   ├── services/
│   │   ├── loader.ts         # Load connector JSON
│   │   ├── storage.ts        # SQLite credential storage
│   │   ├── oauth.ts          # OAuth flow logic
│   │   └── executor.ts       # Function execution
│   ├── cli/                  # CLI tool
│   └── types/                # TypeScript types
├── definitions/              # Connector JSON files
│   ├── gmail/
│   └── slack/
└── data/                     # SQLite database (gitignored)
```

## License

MIT
