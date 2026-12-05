# llm-gateway

A local AI gateway that puts one **OpenAI-compatible API** in front of different model providers, built for use with the [OpenCode](https://opencode.ai) coding agent.

Clients speak Chat Completions. The gateway translates to Google's **Gemini Interactions API** (which keeps conversation history on the server) or to any **OpenAI-compatible** server (which does not), and records what happened to every request.

## Highlights

- **One API, two kinds of provider.** Streaming and non-streaming replies, and tool calling, including parallel calls.
- **History reconciliation.** Clients resend the whole conversation every turn. The gateway sends Gemini only what is new, and rebuilds the server-side chain when the two histories no longer match.
- **Defensive request handling.** Per-conversation locking, request and stream-idle timeouts, client-cancellation propagation, input and output limits, and one error format for every provider.
- **Observability.** Latency (p50/p95), time to first token, token usage, estimated cost, a React dashboard and a Prometheus endpoint.
- **Privacy-minded storage.** No prompt or reply text is written to the database.

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        OC["OpenCode<br/>+ gateway plugin"]
        UI["React dashboard<br/>and playground"]
        OT["Any OpenAI-compatible client"]
    end

    subgraph Gateway["Gateway · Node.js, Express · 127.0.0.1"]
        API["HTTP API<br/>auth, metrics tracking"]
        AD["OpenAI adapters<br/>request and response"]
        CV["Conversation service<br/>lock, fingerprint, chain"]
        RG["Model registry"]
        GP["Gemini provider"]
        OP["OpenAI-compatible provider"]
        DB[("SQLite<br/>sessions, metrics")]
        PM["Prometheus<br/>metrics"]
    end

    OC & UI & OT -->|"/v1/chat/completions"| API
    API --> AD --> CV --> RG
    RG --> GP -->|"Interactions API, SSE"| GEM["Google Gemini"]
    RG --> OP -->|"Chat Completions, SSE"| OAI["OpenAI, OpenRouter,<br/>Groq, Ollama, ..."]
    CV <--> DB
    API --> DB
    API --> PM
    SCR["Prometheus server<br/>(optional)"] -->|"/metrics"| PM
```

### A turn, end to end

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant S as SQLite
    participant P as Gemini

    C->>G: Full conversation + session ID
    G->>G: Authenticate, validate, lock this conversation
    G->>S: Load interaction ID and message hashes
    G->>G: Compare hashes with the client's history
    G->>P: Only the new messages + previous_interaction_id
    P-->>G: Streamed events
    G-->>C: OpenAI-style chunks
    G->>S: Save new interaction ID and hashes, record metrics
```

The chain is saved only after the provider's stream ends normally, so a failed or cancelled turn never leaves a half-written conversation behind.

### How history is reconciled

A server-side chain is only valid while the provider and the client remember the same conversation. A client can break that at any time: by undoing a message, editing one, compacting the context or switching models. The gateway keeps one short hash per message and compares them on every turn.

```mermaid
flowchart TD
    A["Request arrives"] --> B{"Primary turn with a session ID,<br/>on a provider that keeps history?"}
    B -- No --> ST["<b>stateless</b><br/>send full history, retain nothing"]
    B -- Yes --> C{"Saved chain?"}
    C -- No --> NW["<b>new</b><br/>send full history, start a chain"]
    C -- Yes --> D{"Hashes match the<br/>client's history?"}
    D -- No --> RS["<b>reset</b><br/>send full history, start a new chain"]
    D -- Yes --> E["Send only the new messages"]
    E --> F{"Provider still has<br/>the chain?"}
    F -- Yes --> CT["<b>continued</b>"]
    F -- No --> RT["<b>restarted</b><br/>rebuild once from full history"]
```

Differences a client may introduce without changing the conversation are ignored: line endings, whitespace around a message, the formatting of tool arguments, and one reply split over several assistant messages. Indentation and inner spacing count, because they carry meaning in code.

Each response says how its turn was sent, in the `x-gateway-session-mode` header, with `x-gateway-session-reason` when a chain was rebuilt:

| Reason | Meaning |
|---|---|
| `history_changed` | An earlier message differs from what the provider holds |
| `history_shortened` | The client sent less history, for example after undo or compaction |
| `history_extended` | The client has replies the chain never saw, for example after a turn on another model |
| `expired` | The provider no longer has the chain |
| `no_fingerprint` | The chain was saved by an older build |

## Quick start

**Requirements:** Node.js 22.19 or later (developed on 26.13.0), and an API key for Gemini or for an OpenAI-compatible service. A local server such as Ollama needs no key.

1. Install:

```powershell
npm install
```

2. Create your settings file (`cp .env.example .env` on macOS and Linux):

```powershell
Copy-Item .env.example .env
```

3. Edit `.env` and configure at least one provider (see [Configuration](#configuration)).

4. Build the gateway and the dashboard:

```powershell
npm run build
```

5. Start it from the project folder:

```powershell
npm start
```

Open <http://127.0.0.1:4000> and sign in with your `GATEWAY_API_KEY` (`local-gateway` unless you changed it).

### Development mode

Run these in two terminals. The dashboard is then at <http://127.0.0.1:5173> with hot reload.

```powershell
npm run dev
```

```powershell
npm run dev:web
```

## Configuration

All settings come from `.env`; [.env.example](.env.example) has working values for everything except your keys. The gateway checks them at startup and names every missing or invalid one.

### Providers

A provider is enabled by one setting. At least one of the two is needed.

| Provider | Enabled by | Also used | Clients ask for |
|---|---|---|---|
| Gemini | `GEMINI_API_KEY` | `GEMINI_BASE_URL`, `GEMINI_MODEL`, two `GEMINI_*_TIMEOUT_MS` | `gemini` |
| OpenAI-compatible | `OPENAI_MODEL` | `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MAX_TOKENS_FIELD` and optional limits | `openai` |

| Service | `OPENAI_BASE_URL` | Note |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | Set `OPENAI_MAX_TOKENS_FIELD=max_completion_tokens` |
| OpenRouter | `https://openrouter.ai/api/v1` | |
| Groq | `https://api.groq.com/openai/v1` | |
| Ollama | `http://127.0.0.1:11434/v1` | Leave `OPENAI_API_KEY` empty |

### Gateway

| Setting | Purpose |
|---|---|
| `PORT` | Port on `127.0.0.1` |
| `GATEWAY_API_KEY` | Key that clients must send |
| `GATEWAY_DB_PATH` | SQLite file, created on first start |
| `GATEWAY_PRICING_PATH` | Optional price file; `./pricing.json` is used when empty |
| `MAX_OUTPUT_TOKENS` | Upper bound per reply |
| `MAX_INPUT_CHARS` | Upper bound per request: instructions plus the messages sent |
| `SESSION_LOCK_WAIT_TIMEOUT_MS` | How long a turn waits for the previous one in the same conversation |

If you change a default, change it here too:

| You change | Also update |
|---|---|
| `PORT` | `.opencode/opencode.json` (`baseURL`) and `monitoring/prometheus.yml` (`targets`). The dashboard follows `.env` by itself. |
| `GATEWAY_API_KEY` | `.opencode/opencode.json` (`apiKey`) and `monitoring/gateway-key.txt`. Do not commit a private key. |

## Using it with OpenCode

The repository includes the OpenCode configuration, so with the gateway running, start OpenCode **from this folder** (run `npm install` first, which the plugin needs).

- [.opencode/opencode.json](.opencode/opencode.json) registers a `gateway` provider with the models `gemini` and `openai`. `gemini` is the default; if you only configured the other provider, set `"model": "gateway/openai"`. A model whose provider is not configured answers with 404.
- [.opencode/plugins/no-gateway-retries.ts](.opencode/plugins/no-gateway-retries.ts) sends the session ID and request kind, which history reconciliation relies on, and stops automatic retries so a failing request does not use up quota.

To use the gateway from your other projects, you would need to carry this configuration and plugin into your own OpenCode setup. That route is not covered here.

## Using it from other clients

Point any OpenAI-compatible client at `http://127.0.0.1:4000/v1`. In PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/v1/chat/completions -Method Post -Headers @{ Authorization = "Bearer local-gateway"; "x-session-id" = "demo" } -ContentType "application/json" -Body '{"model":"gemini","messages":[{"role":"user","content":"Hello"}]}'
```

`x-session-id` is optional. Without it, every request is served statelessly.

## API

All routes except `/health` and the dashboard's static files need `Authorization: Bearer <GATEWAY_API_KEY>`.

| Route | Purpose |
|---|---|
| `POST /v1/chat/completions` | Chat, streaming or not, with function tools |
| `GET /v1/models` | Configured models |
| `GET /health` | Liveness check |
| `GET /metrics` | Prometheus text format |
| `GET /api/providers` | Model and provider details |
| `GET /api/stats?window=24h` | Totals, latency and time series (`1h`, `24h`, `7d`, `30d`) |
| `GET /api/requests` | Request log, with `limit`, `outcome` and `cursor` |
| `GET /api/sessions`, `GET /api/sessions/:id` | Chained conversations and their turns |

### Errors

Every provider failure is translated into one OpenAI-style error.

| Situation | Status |
|---|---|
| Invalid or unsupported request | 400 |
| Wrong gateway key | 401 |
| Unknown model | 404 |
| Input too large | 413 |
| Provider rate limit or exhausted quota | 429 |
| Provider rejected the gateway's own key, or could not be reached | 502 |
| Waiting too long for the same conversation | 503 |
| Provider timed out | 504 |

Other server errors from a provider keep their status. A failure after streaming has begun is delivered as an error event inside the stream.

## Dashboard

| View | Shows |
|---|---|
| Overview | Totals, p50/p95 latency, time series, session timelines and the request log |
| Models | Each configured model with its latency, tokens, cost and tool calls |
| Playground | A streaming chat that shows how each turn was sent; undo or switch model to watch chains rebuild |
| Compare | One prompt sent to both providers side by side |

The playground and compare views make real requests and use your provider quota.

## Cost estimates

Prices change, so none are built in. Copy [pricing.example.json](pricing.example.json) to `pricing.json` and enter your own prices per million tokens, keyed by the upstream model name. The figures in the example are placeholders. Models without a price show no cost.

## Prometheus (optional)

1. Put your gateway key, and nothing else, in `monitoring/gateway-key.txt` (ignored by git).
2. From the project folder:

```powershell
prometheus --config.file=monitoring/prometheus.yml --storage.tsdb.path=data/prometheus --web.listen-address=127.0.0.1:9090
```

3. Open <http://127.0.0.1:9090> and try:

```promql
sum by (provider, outcome) (gateway_requests_total)
histogram_quantile(0.95, sum by (le, model) (rate(gateway_request_duration_seconds_bucket[5m])))
sum by (model, type) (increase(gateway_tokens_total[1h]))
```

## Data and security

- The gateway listens on `127.0.0.1` only. It is meant to run on your own machine, not to be exposed to a network. Change the default `GATEWAY_API_KEY` if others use the machine.
- Provider keys stay in `.env`.
- The database holds hashed session IDs, message hashes, interaction IDs, tool names (never arguments) and request metrics. Chains are removed after 60 days without use, metrics after 90 days.
- **Your provider still receives your conversation.** For chained Gemini turns the gateway sets `store: true`, so Google retains that history. Titles, compaction and requests without a session ID are sent with `store: false`.

## Project layout

```text
apps/server/src
  adapters/     OpenAI request parsing and response writing
  providers/    provider interface, shared HTTP/SSE transport, gemini/, openai/
  services/     conversation chaining, history fingerprint, session lock, pricing, telemetry
  store/        SQLite schema migrations, sessions, metrics
  handlers/     HTTP route handlers
  middleware/   authentication, metrics tracking, error handling
apps/web/src    React dashboard
monitoring/     Prometheus configuration
.opencode/      OpenCode provider configuration and plugin
```

To add a provider, implement [`ChatProvider`](apps/server/src/providers/provider.ts) and register it in [`registry.ts`](apps/server/src/providers/registry.ts). Clients and the API stay unchanged.

## Design decisions

- **Provider-neutral core.** Adapters translate at both edges, so the conversation logic knows nothing about any vendor's wire format.
- **Rebuild instead of fail.** The client always sends the full history, so a stale or expired chain can be replaced without the user noticing.
- **Hashes instead of transcripts.** Comparing histories does not require keeping them.
- **No provider SDKs.** Requests and server-sent events are handled directly, with the same timeout and cancellation behaviour for every provider.

## Limitations and status

- Text only: images and files are rejected.
- Built for one user on one machine: session locks and Prometheus counters live in memory.
- The Gemini path has been used end to end with OpenCode. The OpenAI-compatible provider has been checked against a simulated server.
- There are no automated tests yet.

## Troubleshooting

| Problem | Fix |
|---|---|
| Install fails with `gyp ERR! find Python` | Keep the project's [.npmrc](.npmrc), which skips an unneeded native rebuild of `better-sqlite3`. Without it you need the build tools described in the [better-sqlite3 guide](https://github.com/WiseLibs/better-sqlite3/blob/HEAD/docs/troubleshooting.md). |
| `Invalid configuration` at startup | Compare `.env` with `.env.example`; the message lists each problem |
| `EADDRINUSE` | Another process uses the port; stop it or change `PORT` |
| `The dashboard has not been built` | Run `npm run build`, or use development mode |

## License

[ISC](LICENSE)
