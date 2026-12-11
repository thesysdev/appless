import test from "node:test";
import assert from "node:assert/strict";
import { connectTools } from "./tools.mjs";
import { generate } from "./generation.mjs";

test("the stdio MCP server discovers and executes the clock and converter", async t => {
  const tools = await connectTools();
  t.after(tools.close);
  assert.deepEqual(tools.definitions.map(d => d.function.name).sort(), ["utilities__convert_mass", "utilities__world_clock"]);
  const run = async (name, args) => {
    const response = JSON.parse(await tools.call(name, JSON.stringify(args)));
    assert.equal(response.isError, false);
    return JSON.parse(response.content[0].text);
  };
  const [clock] = await run("utilities__world_clock", { zones: ["Asia/Kolkata"] });
  assert.equal(clock.zone, "Asia/Kolkata");
  assert.ok(clock.local.length > 10);
  const mass = await run("utilities__convert_mass", { amount: 350, from: "g", to: "oz" });
  assert.equal(mass.value.toFixed(2), "12.35");
  await assert.rejects(tools.call("utilities__missing", "{}"), /Unknown tool/);
});

test("a dropped model stream cannot complete a partial screen", async () => {
  const model = { chat: { completions: { async *create() {
    yield { choices: [{ delta: { content: "root = Col([" } }] };
  } } } };
  const sent = [];
  await assert.rejects(generate({
    model, spec: { root: "Col", components: [], groups: [] }, modelName: "fixture",
    history: [], tools: { definitions: [] }, signal: new AbortController().signal, send: e => sent.push(e)
  }), /did not finish/);
  assert.deepEqual(sent.map(e => e.kind), ["delta"]);
});
