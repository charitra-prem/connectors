interface SetTokenOptions {
  apiUrl: string;
  userId: string;
}

export async function setTokenCommand(
  appId: string,
  token: string,
  options: SetTokenOptions
): Promise<void> {
  const { apiUrl, userId } = options;

  console.log(`\n🔑 Setting API token for ${appId}...\n`);

  try {
    const response = await fetch(`${apiUrl}/credentials/${appId}/api-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: userId,
        api_key: token,
      }),
    });

    const data = await response.json();

    if (!data.success) {
      console.error(`❌ Failed to set token: ${data.error}`);
      process.exit(1);
    }

    console.log(`✅ Token saved for ${appId}`);
    console.log(`\nTest with: bun run cli exec ${appId} ${appId.toUpperCase()}__GET_ME`);
  } catch (error) {
    console.error("❌ Failed to connect to API:", error);
    process.exit(1);
  }
}
