# PCCI Connector API Documentation

## Base URL

**Local:**
```
http://localhost:3005
```

**Cloudflare Tunnel (HTTPS):**
```
https://connector-api.local-pcci.org
```

> Use the Cloudflare URL for OAuth callbacks (required by Slack and recommended for all providers).
> Start tunnel with: `bun run tunnel`

## Authentication

No API authentication required. User credentials are identified by `user_id` parameter.

---

## Endpoints

### List Connectors

```http
GET /connectors
```

**Response:**
```json
{
  "success": true,
  "count": 2,
  "connectors": [
    {
      "app_id": "gmail",
      "display_name": "Gmail",
      "description": "Gmail connector for email operations.",
      "functions": ["GMAIL__MESSAGES_LIST", "GMAIL__SEND_EMAIL", ...]
    }
  ]
}
```

---

### Get Connector Details

```http
GET /connectors/:app_id
```

**Response:**
```json
{
  "success": true,
  "connector": {
    "app_id": "gmail",
    "display_name": "Gmail",
    "description": "Gmail connector for email operations.",
    "functions": [
      {
        "name": "GMAIL__MESSAGES_LIST",
        "description": "List messages in the user's mailbox",
        "parameters": {
          "type": "object",
          "properties": {
            "q": { "type": "string", "description": "Gmail search query" },
            "maxResults": { "type": "integer", "default": 10 }
          }
        }
      }
    ]
  }
}
```

---

### Initiate OAuth

```http
POST /oauth/initiate
Content-Type: application/json

{
  "user_id": "user-123",
  "app_id": "gmail",
  "client_type": "web"  // "web" | "cli" | "cli-manual"
}
```

**Response:**
```json
{
  "success": true,
  "auth_url": "https://accounts.google.com/o/oauth2/v2/auth?...",
  "state": "abc123..."
}
```

---

### Check OAuth Status

```http
POST /oauth/status
Content-Type: application/json

{
  "user_id": "user-123",
  "app_id": "gmail"
}
```

**Response:**
```json
{
  "success": true,
  "connected": true
}
```

---

### Execute Function

```http
POST /execute
Content-Type: application/json

{
  "user_id": "user-123",
  "app_id": "gmail",
  "function_name": "GMAIL__MESSAGES_LIST",
  "arguments": {
    "q": "is:unread",
    "maxResults": 10
  }
}
```

**Response:**
```json
{
  "success": true,
  "result": {
    "messages": [...],
    "resultSizeEstimate": 10
  }
}
```

**Error Response (401 - triggers auto-refresh):**
```json
{
  "success": false,
  "error": "Token expired",
  "code": "TOKEN_EXPIRED"
}
```

---

### List Credentials

```http
GET /credentials?user_id=user-123
```

**Response:**
```json
{
  "success": true,
  "credentials": [
    { "app_id": "gmail", "created_at": 1704067200000 },
    { "app_id": "slack", "created_at": 1704067200000 }
  ]
}
```

---

### Delete Credentials

```http
DELETE /credentials/:app_id?user_id=user-123
```

**Response:**
```json
{
  "success": true,
  "message": "Disconnected from gmail"
}
```

---

### Refresh Token

```http
POST /credentials/:app_id/refresh
Content-Type: application/json

{
  "user_id": "user-123"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Token refreshed"
}
```

---

## Gmail Functions

| Function | Description | Key Parameters |
|----------|-------------|----------------|
| `GMAIL__MESSAGES_LIST` | List messages | `q` (search query), `maxResults` |
| `GMAIL__MESSAGES_BATCH_GET` | Get multiple messages | `ids` (array of message IDs) |
| `GMAIL__THREADS_LIST` | List threads | `q`, `maxResults` |
| `GMAIL__THREADS_GET` | Get a thread | `id` (thread ID) |
| `GMAIL__SEND_EMAIL` | Send email | `to`, `subject`, `body`, `cc`, `bcc` |
| `GMAIL__REPLY_EMAIL` | Reply to email | `threadId`, `to`, `body` |

### Gmail Search Query Examples

```
is:unread                    # Unread emails
after:2025/01/06             # After date
from:someone@example.com     # From specific sender
subject:invoice              # Subject contains
has:attachment               # Has attachments
label:important              # Has label
```

---

## Slack Functions

| Function | Description | Key Parameters |
|----------|-------------|----------------|
| `SLACK__CONVERSATIONS_LIST` | List channels | `types`, `limit` |
| `SLACK__CONVERSATIONS_HISTORY` | Get channel messages | `channel`, `limit` |
| `SLACK__CHAT_POST_MESSAGE` | Send message | `channel`, `text` |
| `SLACK__USERS_LIST` | List users | `limit` |
| `SLACK__USERS_INFO` | Get user info | `user` (user ID) |

---

## Telegram Functions

| Function | Description | Key Parameters |
|----------|-------------|----------------|
| `TELEGRAM__GET_ME` | Get your account info | - |
| `TELEGRAM__GET_DIALOGS` | List chats/groups/channels | `limit` |
| `TELEGRAM__GET_MESSAGES` | Get messages from a chat | `chat_id`, `limit` |
| `TELEGRAM__SEND_MESSAGE` | Send a message | `chat_id`, `text`, `reply_to` |
| `TELEGRAM__GET_ENTITY` | Get user/chat info | `entity` (ID or @username) |
| `TELEGRAM__SEARCH_MESSAGES` | Search messages | `query`, `chat_id`, `limit` |
| `TELEGRAM__FORWARD_MESSAGES` | Forward messages | `from_chat_id`, `to_chat_id`, `message_ids` |
| `TELEGRAM__DELETE_MESSAGES` | Delete messages | `chat_id`, `message_ids` |
| `TELEGRAM__DOWNLOAD_MEDIA` | Download media | `chat_id`, `message_id` |

### Telegram Authentication (API)

Telegram uses MTProto protocol with phone verification:

```bash
# Step 1: Start auth (sends code to phone)
POST /auth/telegram/start
{"user_id": "my-user", "phone": "+1234567890"}

# Step 2: Submit verification code
POST /auth/telegram/code
{"user_id": "my-user", "code": "12345"}

# Step 3 (if 2FA enabled): Submit password
POST /auth/telegram/password
{"user_id": "my-user", "password": "your2fa"}

# Check auth status
GET /auth/telegram/status?user_id=my-user
```

### Telegram CLI Examples

```bash
# Login (interactive)
bun run cli login telegram

# List your chats
bun run cli exec telegram TELEGRAM__GET_DIALOGS --arg limit=10

# Get messages from a chat
bun run cli exec telegram TELEGRAM__GET_MESSAGES --arg chat_id=123456789 --arg limit=20

# Send a message
bun run cli exec telegram TELEGRAM__SEND_MESSAGE --arg chat_id=123456789 --arg text="Hello!"

# Search messages
bun run cli exec telegram TELEGRAM__SEARCH_MESSAGES --arg query="keyword" --arg limit=10
```

---

## Using with LLMs

### OpenAI Function Calling

1. Fetch tools from `/connectors/:app_id`
2. Convert to OpenAI tool format
3. Execute tool calls via `/execute`

See `examples/openai-example.ts` and `examples/openai_example.py` for complete implementations.

### Tool Schema Conversion

Connector function format:
```json
{
  "name": "GMAIL__MESSAGES_LIST",
  "description": "List messages",
  "parameters": { "type": "object", "properties": {...} }
}
```

OpenAI tool format:
```json
{
  "type": "function",
  "function": {
    "name": "GMAIL__MESSAGES_LIST",
    "description": "List messages",
    "parameters": { "type": "object", "properties": {...} }
  }
}
```

---

## Error Codes

| Code | Description |
|------|-------------|
| `NOT_FOUND` | Connector or function not found |
| `NOT_CONNECTED` | User not authenticated with connector |
| `TOKEN_EXPIRED` | OAuth token expired (auto-refresh attempted) |
| `EXECUTION_FAILED` | Function execution failed |
| `INVALID_REQUEST` | Missing or invalid parameters |
