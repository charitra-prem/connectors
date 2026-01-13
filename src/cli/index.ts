#!/usr/bin/env bun
import { Command } from "commander";
import { loginCommand } from "./commands/login";
import { logoutCommand } from "./commands/logout";
import { listCommand } from "./commands/list";
import { executeCommand } from "./commands/execute";
import { statusCommand } from "./commands/status";
import { setTokenCommand } from "./commands/set-token";

const program = new Command();

program
  .name("pcci-connector")
  .description("CLI tool for PCCI Connector API")
  .version("0.1.0");

program
  .command("login <app_id>")
  .description("Connect to a service via OAuth")
  .option("--manual", "Use manual code entry (no browser redirect)")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .option("--user-id <id>", "User ID", "cli-user")
  .action(loginCommand);

program
  .command("logout <app_id>")
  .description("Disconnect from a service")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .option("--user-id <id>", "User ID", "cli-user")
  .action(logoutCommand);

program
  .command("list")
  .description("List available connectors")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .action(listCommand);

program
  .command("status")
  .description("Show connection status for all connectors")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .option("--user-id <id>", "User ID", "cli-user")
  .action(statusCommand);

program
  .command("exec <app_id> <function_name>")
  .description("Execute a connector function")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .option("--user-id <id>", "User ID", "cli-user")
  .option("-a, --arg <key=value>", "Function argument (can be repeated)", (val, prev: string[]) => {
    prev.push(val);
    return prev;
  }, [])
  .option("--json <json>", "JSON arguments")
  .action(executeCommand);

program
  .command("set-token <app_id> <token>")
  .description("Set API token for non-OAuth connectors (e.g., Telegram bot token)")
  .option("--api-url <url>", "API URL", "http://localhost:3005")
  .option("--user-id <id>", "User ID", "cli-user")
  .action(setTokenCommand);

program.parse();
