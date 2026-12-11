import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "appless-utilities", version: "1.0.0" });
const result = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });

server.registerTool("world_clock", {
  description: "Current date and time in up to eight IANA time zones.",
  inputSchema: { zones: z.array(z.string().min(1).max(80)).min(1).max(8) },
  annotations: { readOnlyHint: true }
}, async ({ zones }) => {
  const now = new Date();
  return result(zones.map(zone => ({
    zone, local: new Intl.DateTimeFormat("en-US", {
      timeZone: zone, dateStyle: "full", timeStyle: "long"
    }).format(now)
  })));
});

const grams = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
const unit = z.enum(["g", "kg", "oz", "lb"]);
server.registerTool("convert_mass", {
  description: "Convert a mass between grams, kilograms, ounces and pounds.",
  inputSchema: { amount: z.number(), from: unit, to: unit },
  annotations: { readOnlyHint: true }
}, async ({ amount, from, to }) => result({ amount, from, to, value: amount * grams[from] / grams[to] }));

await server.connect(new StdioServerTransport());
