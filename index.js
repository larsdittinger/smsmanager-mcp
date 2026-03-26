#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_KEY = process.env.SMSMANAGER_API_KEY;
if (!API_KEY) {
  console.error("SMSMANAGER_API_KEY environment variable is required");
  process.exit(1);
}

const HTTP_API_BASE = "https://http-api.smsmanager.cz";

async function sendRequest(endpoint, params) {
  const url = new URL(`${HTTP_API_BASE}/${endpoint}`);
  url.searchParams.set("apikey", API_KEY);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  const res = await fetch(url.toString());
  const text = (await res.text()).trim();

  if (!res.ok) {
    throw new Error(`SmsManager HTTP ${res.status}: ${text}`);
  }

  return text;
}

function parseResponse(text) {
  const parts = text.split("|");
  if (parts[0] === "OK") {
    return { ok: true, message_id: parts[1], phone_number: parts[2] };
  }
  return { ok: false, error_code: parts[1], raw: text };
}

const server = new McpServer({
  name: "smsmanager",
  version: "1.0.0",
});

server.tool(
  "send_sms",
  "Send an SMS message to a phone number via SmsManager.cz. Phone numbers should include country code without + (e.g. 420777123456 for Czech). Max 1000 characters. Returns message_id for reference.",
  {
    phone_number: z
      .string()
      .describe(
        "Recipient phone number with country code, no + prefix (e.g. 420777123456)"
      ),
    message: z
      .string()
      .max(1000)
      .describe("SMS message text, max 1000 characters"),
    gateway: z
      .enum(["high", "economy", "low"])
      .default("high")
      .describe(
        "Delivery quality: high (best, default), economy (cheaper), low (cheapest)"
      ),
  },
  async ({ phone_number, message, gateway }) => {
    try {
      const text = await sendRequest("Send", {
        number: phone_number,
        message,
        gateway,
      });

      const result = parseResponse(text);

      if (!result.ok) {
        return {
          content: [
            {
              type: "text",
              text: `SMS sending failed. Error code: ${result.error_code}\nRaw response: ${result.raw}`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `SMS sent successfully!\nMessage ID: ${result.message_id}\nRecipient: ${result.phone_number}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          { type: "text", text: `Failed to send SMS: ${err.message}` },
        ],
        isError: true,
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("SmsManager MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
