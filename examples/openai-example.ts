/**
 * OpenAI + PCCI Connector Example
 *
 * This example shows how to use Gmail functions as OpenAI tools.
 *
 * Setup:
 *   1. Start the connector server: bun run dev
 *   2. Login to Gmail: bun run cli login gmail
 *   3. Set OPENAI_API_KEY environment variable
 *   4. Run: bun run examples/openai-example.ts
 */

import OpenAI from "openai";

// Use localhost for local development, Cloudflare URL for production/HTTPS
const CONNECTOR_API = process.env.CONNECTOR_API || "http://localhost:3005";
// Alternative: "https://connector-api.local-pcci.org"

const USER_ID = process.env.CONNECTOR_USER_ID || "cli-user";

// Initialize OpenAI client
const openai = new OpenAI();

// Fetch available tools from connector API
async function getConnectorTools(appId: string): Promise<OpenAI.ChatCompletionTool[]> {
  const res = await fetch(`${CONNECTOR_API}/connectors/${appId}`);
  const data = await res.json();

  if (!data.success) {
    throw new Error(`Failed to get connector: ${data.error}`);
  }

  // Convert connector functions to OpenAI tool format
  return data.connector.functions.map((fn: any) => ({
    type: "function" as const,
    function: {
      name: fn.name,
      description: fn.description,
      parameters: fn.parameters || { type: "object", properties: {} },
    },
  }));
}

// Execute a connector function
async function executeFunction(appId: string, functionName: string, args: object): Promise<any> {
  const res = await fetch(`${CONNECTOR_API}/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id: USER_ID,
      app_id: appId,
      function_name: functionName,
      arguments: args,
    }),
  });

  const data = await res.json();
  if (!data.success) {
    throw new Error(`Execution failed: ${data.error}`);
  }
  return data.result;
}

// Main chat loop with tool calling
async function chat(userMessage: string) {
  console.log("\n👤 User:", userMessage);

  // Get Gmail tools
  const tools = await getConnectorTools("gmail");

  const messages: OpenAI.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `You are a helpful assistant with access to the user's Gmail.
You can list emails, read threads, and send emails.
When listing emails, use Gmail search syntax for the 'q' parameter (e.g., "after:2025/01/06", "from:someone@example.com", "is:unread").
Always summarize results concisely.`,
    },
    { role: "user", content: userMessage },
  ];

  // Initial completion
  let response = await openai.chat.completions.create({
    model: "gpt-4o",
    messages,
    tools,
    tool_choice: "auto",
  });

  let assistantMessage = response.choices[0].message;

  // Handle tool calls in a loop
  while (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
    console.log("\n🔧 Tool calls:", assistantMessage.tool_calls.map((tc) => tc.function.name).join(", "));

    messages.push(assistantMessage);

    // Execute each tool call
    for (const toolCall of assistantMessage.tool_calls) {
      const functionName = toolCall.function.name;
      const args = JSON.parse(toolCall.function.arguments);

      console.log(`   Executing ${functionName}...`);

      try {
        const result = await executeFunction("gmail", functionName, args);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      } catch (error: any) {
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify({ error: error.message }),
        });
      }
    }

    // Get next response
    response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages,
      tools,
      tool_choice: "auto",
    });

    assistantMessage = response.choices[0].message;
  }

  console.log("\n🤖 Assistant:", assistantMessage.content);
  return assistantMessage.content;
}

// Example usage
async function main() {
  console.log("=".repeat(60));
  console.log("OpenAI + PCCI Connector Example");
  console.log("=".repeat(60));

  // Example queries
  const queries = [
    "List my 5 most recent emails",
    // "Show me unread emails from last week",
    // "Find emails from github.com",
  ];

  for (const query of queries) {
    await chat(query);
    console.log("\n" + "=".repeat(60));
  }
}

main().catch(console.error);
