import http from "node:http";
import OpenAI from "openai";
import { connectTools } from "./tools.mjs";
import { generate } from "./generation.mjs";

const tools = await connectTools(process.env.MCP_CONFIG);
const model = new OpenAI({
  baseURL: process.env.MODEL_BASE_URL || "http://127.0.0.1:8000/v1",
  apiKey: process.env.MODEL_API_KEY || "local",
  maxRetries: 0, timeout: 120_000
});
const server = http.createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/screen") return res.writeHead(404).end();
  if (req.headers.origin || req.headers["content-type"]?.split(";")[0] !== "application/json") return res.writeHead(403).end();
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const send = event => res.write(JSON.stringify(event) + "\n");
  try {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > 1_000_000) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const { messages, spec } = JSON.parse(Buffer.concat(chunks).toString());
    if (!Array.isArray(messages) || !messages.length || messages.at(-1)?.role !== "user" ||
        !messages.every(m => ["user", "assistant"].includes(m?.role) && typeof m.content === "string")) {
      return res.writeHead(400).end();
    }
    const library = JSON.parse(spec);
    const history = messages.map(({ role, content }) => ({ role, content }));
    res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
    res.flushHeaders();
    await generate({ model, modelName: process.env.MODEL_NAME || "OUI-1", spec: library,
      history, tools, send, signal: controller.signal });
  } catch (error) {
    if (!res.headersSent) res.writeHead(400);
    else if (!controller.signal.aborted) {
      const text = error instanceof OpenAI.APIError ? "Model request failed (" + (error.status ?? "connection error") + "). Check the gateway's model settings." : error.message;
      send({ kind: "error", text });
    }
  } finally { res.end(); }
});

server.listen(Number(process.env.PORT || 8787), "127.0.0.1", () => {
  console.log("AppLess gateway listening at http://127.0.0.1:" + server.address().port);
});
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, async () => {
  server.close(); server.closeAllConnections(); await tools.close();
});
