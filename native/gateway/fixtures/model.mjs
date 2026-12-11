// An OpenAI-compatible test double used only by the simulator integration test.
import http from "node:http";
const server = http.createServer(async (req, res) => {
  if (req.url !== "/v1/chat/completions") return res.writeHead(404).end();
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { messages, tools } = JSON.parse(Buffer.concat(chunks).toString());
  const name = "utilities__convert_mass";
  if (!tools?.some(t => t.function.name === name)) return res.writeHead(400).end();
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  function chunk(delta, finish_reason = null) {
    res.write("data: " + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + "\n\n");
  }
  const last = messages.at(-1);
  if (last.role === "tool") {
    const payload = JSON.parse(last.content);
    const value = JSON.parse(payload.content[0].text).value.toFixed(2);
    chunk({ content: 'root = Col([Title("Kitchen converter"), ' });
    chunk({ content: 'Card([Text("' + value + ' ounces", "lg"), Button("Show original", @ToAssistant("Show original amount"))])])' });
    chunk({}, "stop");
  } else if (last.content.startsWith("Show original amount") && messages.some(m => m.role === "assistant" && m.content?.includes("12.35 ounces"))) {
    chunk({ content: 'root = Col([Title("Original amount"), Text("350 grams")])' });
    chunk({}, "stop");
  } else {
    chunk({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name, arguments: '{"amount":350,' } }] });
    chunk({ tool_calls: [{ index: 0, function: { arguments: '"from":"g","to":"oz"}' } }] });
    chunk({}, "tool_calls");
  }
  res.end("data: [DONE]\n\n");
});
server.listen(Number(process.env.FIXTURE_PORT || 58741), "127.0.0.1", () => console.log("Model fixture ready"));
