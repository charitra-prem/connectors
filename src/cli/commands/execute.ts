interface ExecuteOptions {
  apiUrl: string;
  userId: string;
  arg: string[];
  json?: string;
}

export async function executeCommand(
  appId: string,
  functionName: string,
  options: ExecuteOptions
): Promise<void> {
  const { apiUrl, userId, arg, json } = options;

  try {
    // Parse arguments
    let args: Record<string, unknown> = {};

    if (json) {
      try {
        args = JSON.parse(json);
      } catch {
        console.error("❌ Invalid JSON arguments");
        process.exit(1);
      }
    }

    // Parse key=value args
    for (const a of arg) {
      const eqIndex = a.indexOf("=");
      if (eqIndex === -1) {
        console.error(`❌ Invalid argument format: ${a} (expected key=value)`);
        process.exit(1);
      }
      const key = a.slice(0, eqIndex);
      let value: unknown = a.slice(eqIndex + 1);

      // Try to parse as JSON (for arrays, objects, numbers, booleans)
      try {
        value = JSON.parse(value as string);
      } catch {
        // Keep as string
      }

      args[key] = value;
    }

    console.log(`\n⚡ Executing ${functionName}...\n`);

    const response = await fetch(`${apiUrl}/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: userId,
        app_id: appId,
        function_name: functionName,
        arguments: args,
      }),
    });

    const result = (await response.json()) as {
      success: boolean;
      data?: unknown;
      error?: string;
      action?: string;
    };

    if (!result.success) {
      if (result.action === "oauth_required") {
        console.error(`❌ Not connected to ${appId}`);
        console.log(`\nRun: pcci-connector login ${appId}\n`);
      } else {
        console.error("❌ Error:", result.error);
      }
      process.exit(1);
    }

    console.log("✅ Success!\n");
    console.log("─".repeat(60));
    console.log(JSON.stringify(result.data, null, 2));
    console.log("─".repeat(60) + "\n");
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
