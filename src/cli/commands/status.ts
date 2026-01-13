interface StatusOptions {
  apiUrl: string;
  userId: string;
}

export async function statusCommand(options: StatusOptions): Promise<void> {
  const { apiUrl, userId } = options;

  try {
    // Get available connectors
    const connectorsResponse = await fetch(`${apiUrl}/connectors`);
    if (!connectorsResponse.ok) {
      console.error("❌ Failed to list connectors");
      process.exit(1);
    }

    const connectorsData = (await connectorsResponse.json()) as {
      connectors: Array<{ app_id: string; display_name: string }>;
    };

    // Get user's credentials
    const credentialsResponse = await fetch(
      `${apiUrl}/credentials?user_id=${encodeURIComponent(userId)}`
    );

    const credentialsData = (await credentialsResponse.json()) as {
      credentials: Array<{ app_id: string; connected_at: string }>;
    };

    const connectedIds = new Set(credentialsData.credentials?.map((c) => c.app_id) || []);

    console.log(`\n🔌 Connection Status (user: ${userId})\n`);
    console.log("─".repeat(50));

    for (const connector of connectorsData.connectors) {
      const isConnected = connectedIds.has(connector.app_id);
      const status = isConnected ? "✅ Connected" : "⚪ Not connected";
      console.log(`  ${connector.display_name.padEnd(20)} ${status}`);
    }

    console.log("─".repeat(50));

    const connectedCount = connectedIds.size;
    const totalCount = connectorsData.connectors.length;
    console.log(`\n  ${connectedCount}/${totalCount} connectors connected\n`);
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
