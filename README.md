# Vouch — Night-Shift Handover

Generates a **night-shift handover for a hotel's morning manager**. Each night
(~23:00–07:00) front-desk events are recorded — some structured, some as free-text
prose, sometimes not in English. When the shift ends, this service consolidates
everything, **tracks issues across nights**, prioritizes by urgency, and presents a
concise, **action-first** summary a manager can trust at 7am.

It runs unattended, across many hotels, every night — so the bar is **grounding**:
every statement traces to its source, and conflicts / incomplete entries are **flagged
for a human**, never silently resolved.

> Full reasoning is in [`DECISIONS.md`](DECISIONS.md); the working agreement is in
> [`CLAUDE.md`](CLAUDE.md) / [`AGENTS.md`](AGENTS.md); the task is in [`BRIEF.md`](BRIEF.md).

## How it works

One 4-stage pipeline: **ingest → normalize → reconcile → render**.

```
events.json ──┐
              ├─► unified Event ─► thread (room+topic) ─► handover
night-logs ───┘   + sourceQuote     + 3-bucket classify   3 priority buckets
   (prose)        + provenance       + priority + flags    action-first
      ▲
      └─ model ONLY here: extract prose → structured Events (sourceQuote required)
```

- The **model is used at one point only** — turning messy/multilingual prose into
  structured Events, each carrying a verbatim `sourceQuote`. An extracted item whose
  quote isn't a literal substring of the input is **dropped** (anti-hallucination).
- **Threading, classification, prioritization, and rendering are deterministic code** —
  so a bad handover can always be traced to a rule, not a model's opinion.
- Each item is tagged with a cross-night **status** (still open / new tonight / resolved
  overnight) and a **priority** (on fire / pending / FYI), and shows its source inline.

## Run locally

Requires Node.js ≥ 20.

```bash
npm install
cp .env.example .env        # add HF_TOKEN to enable prose extraction (optional)
```

The model is an **open-source model on Hugging Face** (default
`Qwen/Qwen2.5-7B-Instruct`, strong on the Mandarin entries) called via the
OpenAI-compatible Inference Providers router — set `HF_TOKEN`. The provider is
swappable: set `MODEL_PROVIDER=gemini` (+ `GEMINI_API_KEY`) for Gemini, or point
`HF_BASE_URL` at a self-hosted TGI endpoint. Only `src/ingest/modelClient.ts` knows.

**One-shot CLI** (prints the handover and exits; logs go to stderr, payload to stdout):

```bash
npm run cli -- sample            # JSON handover from the bundled sample data
npm run cli -- sample --html > handover.html
npm run cli -- path/to/events.json path/to/night-logs.md
```

**HTTP server**:

```bash
npm run dev                      # watch mode on PORT (default 3000)
```

```bash
# Generate from the bundled sample (browsable / curl-able):
curl http://localhost:3000/handover/sample
curl http://localhost:3000/handover/sample?format=html

# Generate from your own data:
curl -X POST http://localhost:3000/handover \
  -H 'content-type: application/json' \
  -d '{ "hotel": {"id":"lumen-sg","timezone":"+08:00"},
        "events": [ /* events.json `events` array */ ],
        "nightLogs": "free-text night log..." }'
```

`POST /handover` returns JSON by default, or HTML with `?format=html` /
`Accept: text/html`. Errors return `{ error, requestId }` with the right status.

> **No token, or the model fails?** The pipeline **fails safe**: the night log is
> attached as a `parse-failure` item flagged for manual review — never a false
> "all clear". (Verified live against a real provider error during the build.)

## Deployed demo

Hosted at **https://vouch.altamis.dev** (Docker container behind Cloudflare TLS):

```bash
curl https://vouch.altamis.dev/handover/sample
curl "https://vouch.altamis.dev/handover/sample?format=html"
```

## Docker

```bash
docker build -t vouch-handover .
docker run --rm -p 3000:3000 -e HF_TOKEN=$HF_TOKEN vouch-handover   # server
HF_TOKEN=$HF_TOKEN ./vouch sample                                   # one-shot CLI
```

The `./vouch` wrapper passes its arguments through to the container's CLI mode.

## Develop

```bash
npm test          # vitest — trap-case suite (grounding, threading, shift, extraction)
npm run lint      # eslint + prettier
```

Tests focus on the traps that matter: prompt injection reported-not-obeyed, the 312
no-show conflict flagged, the 226 damage charge flagged incomplete, room 112 aircon
threaded across nights, and the 23:00–07:00 shift boundary. Only the extraction test
mocks the model; everything else runs on the deterministic layer.
