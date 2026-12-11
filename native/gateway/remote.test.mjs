import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { connectTools } from "./tools.mjs";

test("two HTTP MCP servers can expose the same tool name alongside the bundled server", async t => {
  const config = [];
  for (const name of ["first", "second"]) {
    const httpServer = http.createServer(async (req, res) => {
      if (req.method !== "POST") return res.writeHead(405).end();
      const server = new McpServer({ name, version: "1" });
      server.registerTool("lookup", { description: "Identify server" }, async () => ({ content: [{ type: "text", text: name }] }));
      server.registerTool("excluded", {}, async () => ({ content: [] }));
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.once("close", () => { void server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    });
    httpServer.listen(0, "127.0.0.1");
    await once(httpServer, "listening");
    t.after(() => { httpServer.closeAllConnections(); httpServer.close(); });
    config.push({ name, url: "http://127.0.0.1:" + httpServer.address().port + "/mcp", tools: ["lookup"] });
  }
  const dir = await mkdtemp(join(tmpdir(), "appless-mcp-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "servers.json");
  await writeFile(file, JSON.stringify(config));
  const tools = await connectTools(file);
  try {
    for (const { name } of config) {
      const response = JSON.parse(await tools.call(name + "__lookup", "{}"));
      assert.equal(response.content[0].text, name);
      await assert.rejects(tools.call(name + "__excluded", "{}"), /Unknown tool/);
    }
  } finally { await tools.close(); }
});
