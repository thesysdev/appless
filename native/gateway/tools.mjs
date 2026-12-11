import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export async function connectTools(configPath) {
  const clients = [];
  const routes = new Map();
  const definitions = [];
  const close = () => Promise.allSettled(clients.map(client => client.close()));

  async function add(name, transport, allowed) {
    const client = new Client({ name: "appless", version: "1.0.0" });
    clients.push(client);
    await client.connect(transport);
    let cursor;
    const seen = new Set();
    do {
      const page = await client.listTools({ cursor });
      for (const tool of page.tools) {
        if (!allowed.includes(tool.name)) continue;
        const alias = name + "__" + tool.name;
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(alias) || routes.has(alias)) {
          throw new Error("Invalid or duplicate model tool name: " + alias);
        }
        routes.set(alias, { client, name: tool.name });
        definitions.push({ type: "function", function: {
          name: alias, description: tool.description || tool.name, parameters: tool.inputSchema
        } });
      }
      cursor = page.nextCursor;
      if (cursor && seen.has(cursor)) throw new Error("Repeated MCP tool cursor on " + name);
      seen.add(cursor);
    } while (cursor);
    for (const tool of allowed) {
      if (!routes.has(name + "__" + tool)) throw new Error("Missing configured tool: " + name + "/" + tool);
    }
  }

  try {
    await add("utilities", new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(new URL("./utilities.mjs", import.meta.url))]
    }), ["world_clock", "convert_mass"]);
    if (configPath) {
      const servers = JSON.parse(await readFile(configPath, "utf8"));
      for (const { name, url, tools, tokenEnv } of servers) {
        if (!Array.isArray(tools) || !tools.length) throw new Error("List enabled tools for " + name);
        const endpoint = new URL(url);
        if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname))) {
          throw new Error("Remote MCP endpoints require HTTPS.");
        }
        if (tokenEnv && !process.env[tokenEnv]) throw new Error("Missing environment variable " + tokenEnv);
        const requestInit = tokenEnv ? { headers: { Authorization: "Bearer " + process.env[tokenEnv] } } : {};
        await add(name, new StreamableHTTPClientTransport(endpoint, { requestInit }), tools);
      }
    }
    return {
      definitions, close,
      async call(alias, argumentsText, signal) {
        const route = routes.get(alias);
        if (!route) throw new Error("Unknown tool " + alias);
        const args = JSON.parse(argumentsText || "{}");
        const response = await route.client.callTool({ name: route.name, arguments: args }, undefined, { signal });
        return JSON.stringify({ isError: response.isError === true, content: response.structuredContent ?? response.content });
      }
    };
  } catch (error) { await close(); throw error; }
}
