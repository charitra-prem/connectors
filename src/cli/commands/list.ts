interface ListOptions {
  apiUrl: string;
}

export async function listCommand(options: ListOptions): Promise<void> {
  const { apiUrl } = options;

  try {
    const response = await fetch(`${apiUrl}/connectors`);

    if (!response.ok) {
      console.error("❌ Failed to list connectors");
      process.exit(1);
    }

    const data = (await response.json()) as {
      connectors: Array<{
        app_id: string;
        display_name: string;
        description: string;
        functions: string[];
      }>;
    };

    console.log("\n📦 Available Connectors\n");
    console.log("─".repeat(60));

    for (const connector of data.connectors) {
      console.log(`\n${connector.display_name} (${connector.app_id})`);
      console.log(`  ${connector.description.slice(0, 80)}${connector.description.length > 80 ? "..." : ""}`);
      console.log(`  Functions: ${connector.functions.length}`);
    }

    console.log("\n" + "─".repeat(60));
    console.log(`\nTotal: ${data.connectors.length} connectors\n`);
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
