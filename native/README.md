# AppLess for iPhone

Ask for a screen, watch it render in SwiftUI, and tap a generated action to continue. Home keeps your recent screens and their form state for the current session. The offline counter works immediately, including its buttons.

The iOS target uses the released **OpenUI** and **OpenUIIntelligentUI** products at **1.3.0**. It sends the installed library's exported spec to the gateway, which builds the model prompt with the matching lang-core release. The gateway streams OpenUI Lang back to the native renderer.

## Run locally

1. Open `native/AppLess.xcodeproj` in Xcode 27 or later. Select the AppLess scheme and an iPhone simulator running iOS 17 or later. Enable the OpenUI macro if Xcode asks.
2. Start OUI-1 using the [repository setup](../README.md#quick-start), or configure another OpenAI-compatible model that supports streaming chat completions and function calls.
3. From `native/gateway`, run the following with Node 24.

   ```sh
   npm ci
   npm start
   ```

4. Run the iOS app. Choose **World clock**, **Kitchen converter**, or enter your own request. Use **Home** to reopen a previous screen.

The gateway listens on `127.0.0.1:8787` and defaults to OUI-1 at `http://127.0.0.1:8000/v1`. Override with `MODEL_BASE_URL`, `MODEL_NAME`, `MODEL_API_KEY` and `PORT` in the gateway process. The simulator can reach the Mac's loopback address. A physical device needs a reachable HTTPS gateway behind access control. Set its URL in the app's connection settings. The reference gateway is for local development.

## MCP integrations

One bundled stdio MCP server supplies two real tools. World clock reads the current time in IANA zones. Mass conversion supports grams, kilograms, ounces and pounds. The gateway discovers the tool schemas, sends the model its permitted tools, executes calls on the originating server, and returns the results to the model before it finishes the screen.

To add Streamable HTTP MCP servers, create `native/gateway/mcp.local.json`. Each entry names a server, its endpoint and the exact tool names that AppLess may invoke. Use an optional environment variable name for a bearer token. Select read-only tools for this version because model-initiated calls execute automatically.

```json
[
  {
    "name": "catalog",
    "url": "https://your-mcp-host.example/mcp",
    "tools": ["search_catalog"],
    "tokenEnv": "CATALOG_MCP_TOKEN"
  }
]
```

Start with `MCP_CONFIG=./mcp.local.json npm start`. The model sees a server-qualified name for each tool. Add further entries for additional servers. Credentials stay in the gateway environment.

## Verify

Run `npm test` in `native/gateway` to exercise the bundled MCP server, two local HTTP MCP servers, and incomplete model streams. The AppLess scheme also includes simulator UI tests for local interaction and state restoration.

The optional gateway UI test runs a deterministic model fixture with the real gateway, MCP client, converter and Swift renderer. From `native/gateway`, start these commands in two terminals.

```sh
FIXTURE_PORT=58741 node fixtures/model.mjs
PORT=18787 MODEL_BASE_URL=http://127.0.0.1:58741/v1 npm start
```

From `native`, select an installed simulator and run the tests.

```sh
TEST_RUNNER_APPLESS_TEST_GATEWAY=http://127.0.0.1:18787 \
  xcodebuild -project AppLess.xcodeproj -scheme AppLess \
  -destination 'platform=iOS Simulator,name=iPhone 16' \
  -parallel-testing-enabled NO -skipMacroValidation test
```
