interface LogoutOptions {
  apiUrl: string;
  userId: string;
}

export async function logoutCommand(
  appId: string,
  options: LogoutOptions
): Promise<void> {
  const { apiUrl, userId } = options;

  try {
    const response = await fetch(
      `${apiUrl}/credentials/${appId}?user_id=${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );

    if (!response.ok) {
      const error = await response.json();
      console.error("❌ Failed to disconnect:", (error as any).error);
      process.exit(1);
    }

    const result = (await response.json()) as { deleted: boolean };

    if (result.deleted) {
      console.log(`✅ Disconnected from ${appId}\n`);
    } else {
      console.log(`ℹ️  Not connected to ${appId}\n`);
    }
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
