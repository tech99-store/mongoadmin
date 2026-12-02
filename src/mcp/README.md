# Mongo Admin AI: MCP server and chat

Everything AI-related lives in this folder. Files under `src/app` only re-export from here.

| File | What it does |
|---|---|
| `tools.ts` | The one tool set used by MCP and the chat (find, count, aggregate, schema, indexes, stats, explain, and chat-only write proposals). Runs with the user's roles; every call goes to the audit log. |
| `store.ts` | Connection AI policy, chat models (keys encrypted) and personal access tokens (only the SHA-256 is stored). |
| `server.ts` | MCP server (Streamable HTTP, stateless) at `/api/mcp`. Read-only. |
| `agent.ts` | Chat agent loop and the two model adapters (Anthropic, OpenAI-compatible). |
| `pending.ts` | Changes proposed by the chat wait here until the user presses Confirm (10 min). |
| `api.ts` | HTTP handlers for `/api/ai/*`. |
| `ui/` | AI settings page (`/ai`) and the chat side panel. |

## Rules

- **Connection policy** (AI page, admins): `off` · `local` (only models marked local) · `any`.
  New production connections start on `local`.
- **MCP clients** (Claude, ChatGPT, Cursor, VS Code) see only connections with policy `any`, and can only read.
- **Chat writes** (insert / update many / delete many) need the editor role and only run after Confirm.
- Drop / wipe are never available to AI.
- Limits: 50 documents per call, 24 KB of tool output, query time limits, `$out` / `$merge` blocked.

## Connect an MCP client

1. Mongo Admin → AI → **Create token** (copy it; it is shown once).
2. Use the snippet on that page, for example Claude Code:

```bash
claude mcp add --transport http mongo-admin https://your-host/api/mcp \
  --header "Authorization: Bearer ma_…"
```

Claude.ai and ChatGPT connectors run in the cloud: they need a public HTTPS address and OAuth sign-in
(not built yet; tokens work for Claude Code, Claude Desktop via `mcp-remote`, Cursor and VS Code).

## Bring your own model: the contract

Any server that implements the **OpenAI Chat Completions API with tool calling** works
(Ollama, vLLM, LM Studio, llama.cpp server, LiteLLM, TGI, OpenAI, Grok, Gemini, OpenRouter, Groq…).

**Request** Mongo Admin sends:

```http
POST {Base URL}/chat/completions
Authorization: Bearer {key}        # only if a key is set
Content-Type: application/json

{
  "model": "your-model",
  "messages": [
    { "role": "system", "content": "…" },
    { "role": "user", "content": "How many orders today?" }
  ],
  "tools": [
    { "type": "function", "function": { "name": "count", "description": "…", "parameters": { "type": "object", "properties": { … } } } }
  ],
  "tool_choice": "auto"
}
```

**Response** your server returns: either a final answer

```json
{ "choices": [{ "message": { "role": "assistant", "content": "There are 42 orders today." } }] }
```

or tool calls (`arguments` is a JSON **string**):

```json
{ "choices": [{ "message": { "role": "assistant", "content": null, "tool_calls": [
  { "id": "call_1", "type": "function", "function": { "name": "count", "arguments": "{\"connection_id\":\"…\",\"database\":\"shop\",\"collection\":\"orders\"}" } }
] } }] }
```

Mongo Admin runs the tools and sends the results back as
`{ "role": "tool", "tool_call_id": "call_1", "content": "…" }`, then calls the model again (up to 10 rounds).

Claude uses Anthropic's own format: `POST {Base URL}/v1/messages` with `x-api-key`.

### Ollama

```bash
ollama pull llama3.1          # or qwen2.5, mistral: needs tool calling
```

Add model → **Ollama (local)** → Base URL `http://localhost:11434/v1` (from Docker: `http://host.docker.internal:11434/v1`),
tick **Runs on infrastructure we control**, then press **Test**.
