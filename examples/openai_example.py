"""
OpenAI + PCCI Connector Example (Python)

This example shows how to use Gmail functions as OpenAI tools.

Setup:
    1. Start the connector server: bun run dev
    2. Login to Gmail: bun run cli login gmail
    3. Set OPENAI_API_KEY environment variable
    4. Install: pip install openai requests
    5. Run: python examples/openai_example.py
"""

import json
import os
import requests
from openai import OpenAI

# Use localhost for local development, Cloudflare URL for production/HTTPS
CONNECTOR_API = os.environ.get("CONNECTOR_API", "http://localhost:3005")
# Alternative: "https://connector-api.local-pcci.org"

USER_ID = os.environ.get("CONNECTOR_USER_ID", "cli-user")

client = OpenAI()


def get_connector_tools(app_id: str) -> list:
    """Fetch available tools from connector API and convert to OpenAI format."""
    res = requests.get(f"{CONNECTOR_API}/connectors/{app_id}")
    data = res.json()

    if not data.get("success"):
        raise Exception(f"Failed to get connector: {data.get('error')}")

    tools = []
    for fn in data["connector"]["functions"]:
        tools.append({
            "type": "function",
            "function": {
                "name": fn["name"],
                "description": fn.get("description", ""),
                "parameters": fn.get("parameters", {"type": "object", "properties": {}}),
            },
        })
    return tools


def execute_function(app_id: str, function_name: str, args: dict) -> dict:
    """Execute a connector function."""
    res = requests.post(
        f"{CONNECTOR_API}/execute",
        json={
            "user_id": USER_ID,
            "app_id": app_id,
            "function_name": function_name,
            "arguments": args,
        },
    )
    data = res.json()

    if not data.get("success"):
        raise Exception(f"Execution failed: {data.get('error')}")

    return data["result"]


def chat(user_message: str) -> str:
    """Chat with tool calling support."""
    print(f"\n👤 User: {user_message}")

    # Get Gmail tools
    tools = get_connector_tools("gmail")

    messages = [
        {
            "role": "system",
            "content": """You are a helpful assistant with access to the user's Gmail.
You can list emails, read threads, and send emails.
When listing emails, use Gmail search syntax for the 'q' parameter (e.g., "after:2025/01/06", "from:someone@example.com", "is:unread").
Always summarize results concisely.""",
        },
        {"role": "user", "content": user_message},
    ]

    # Initial completion
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=messages,
        tools=tools,
        tool_choice="auto",
    )

    assistant_message = response.choices[0].message

    # Handle tool calls in a loop
    while assistant_message.tool_calls:
        tool_names = [tc.function.name for tc in assistant_message.tool_calls]
        print(f"\n🔧 Tool calls: {', '.join(tool_names)}")

        messages.append(assistant_message)

        # Execute each tool call
        for tool_call in assistant_message.tool_calls:
            function_name = tool_call.function.name
            args = json.loads(tool_call.function.arguments)

            print(f"   Executing {function_name}...")

            try:
                result = execute_function("gmail", function_name, args)
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps(result),
                })
            except Exception as e:
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps({"error": str(e)}),
                })

        # Get next response
        response = client.chat.completions.create(
            model="gpt-4o",
            messages=messages,
            tools=tools,
            tool_choice="auto",
        )

        assistant_message = response.choices[0].message

    print(f"\n🤖 Assistant: {assistant_message.content}")
    return assistant_message.content


def main():
    print("=" * 60)
    print("OpenAI + PCCI Connector Example (Python)")
    print("=" * 60)

    # Example queries
    queries = [
        "List my 5 most recent emails",
        # "Show me unread emails from last week",
        # "Find emails from github.com",
    ]

    for query in queries:
        chat(query)
        print("\n" + "=" * 60)


if __name__ == "__main__":
    main()
