# undastnd-ai

A decoupled, observable customer feedback triage engine powered by Gemini and the Vercel AI SDK (`generateText` + `Output.object`), paired with pluggable local RAG, multi-turn clarification state management, deterministic routing, and an automated evaluation suite.

## Architecture

```text
Incoming Signal
     │
     ▼
1. Zod Validation (CustomerFeedbackSignalSchema)
     │
     ▼
2. Pluggable RAG (ContextRetriever / LocalDocRetriever)
   └─ Blended token-overlap scoring + minScore threshold
     │
     ▼
3. LLM Triage (Gemini via AI SDK)
   └─ Retries, AbortSignal.timeout, typed error classification
     │
     ▼
4. Deterministic Routing (routingDecision)
   └─ Maps triage fields → route_to_queue | escalate_to_human | request_clarification | log_feedback
     │
     ▼
5. Action Execution & Atomic Persistence (JsonFeedbackRepository)
   └─ Full audit trail: createdAt, updatedAt, clarificationHistory, turnCount, retrievedContextIds
```

### Multi-Turn Flow

* **New message:** `pipeline.run(input)` validates, retrieves context, triages, routes, and persists.
* **Follow-up reply:** `pipeline.submitClarification(id, replyText)` checks that the record is `awaiting_clarification`, merges the original feedback + conversation transcript, re-runs RAG with combined context, re-triages, and transitions cleanly to its next state.

## Key Design Trade-Offs

* **Deterministic routing over raw LLM routing:** The LLM extracts structured *signals* (`category`, `urgency`, `needsClarification`), while plain TypeScript (`routingDecision`) decides the action. This guarantees predictable, auditable, testable routing rules—no prompt drift silently sending critical billing issues to a low-priority log.
* **Strict schema boundaries (Zod):** Inputs, LLM outputs (`TriageSignalSchema`), and persisted records (`FeedbackRecordSchema`) are validated at every boundary. Backward-compatible defaults on `clarificationHistory` and `turnCount` prevent old records from breaking new code.
* **Zero-dependency pluggable RAG (`LocalDocRetriever`):** Instead of forcing a vector database from day one, the `ContextRetriever` interface decouples retrieval from the pipeline. `LocalDocRetriever` uses light stemming and blended overlap scoring (`0.7 * queryCoverage + 0.3 * chunkCoverage`) with `minScore: 0.18` to prevent cross-topic context pollution.
* **Typed error classification (`TriageErrorKind`):** `src/services/triage.ts` wraps LLM calls with `maxRetries` and `AbortSignal.timeout`, classifying failures into `timeout`, `retries_exhausted`, `api_error`, `schema_error`, or `unknown` without brittle string matching.
* **Caller-owned channel routing:** Deciding *when* to call `run()` vs `submitClarification()` lives outside the pipeline (e.g., HTTP endpoint, email `In-Reply-To`, Slack `thread_ts`), keeping the core engine channel-agnostic.

## Local Setup

### Prerequisites

* Node.js 20+
* A Google Gemini API key

### Install & Configure

```bash
git clone <your-repo-url>
cd undastnd-ai
npm install
```

Create a `.env` file in the project root:

```env
GOOGLE_GENERATIVE_AI_API_KEY=your_api_key_here
```

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run demo:rag` | Side-by-side comparison of Baseline vs. `LocalDocRetriever` RAG |
| `npm run demo:multiturn` | Multi-turn clarification flow (`awaiting_clarification` → `queued` + guardrail rejection) |
| `npm run eval` | Run the automated evaluation suite against `EVAL_DATASET` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |

## Latest Eval Baseline

```text
Overall exact match : 83% (5/6)
Category accuracy   : 83% (5/6)
Urgency accuracy    : 100% (6/6)
Clarification flag  : 83% (5/6)
Deterministic route : 100% (6/6)
RAG retrieval check : 100% (6/6)
```

*(The single borderline miss is `eval-ambiguous-billing-vs-bug`, intentionally retained in the dataset as a sensitivity check for prompt/model updates.)*

## Roadmap Status

- [x] **Step 1:** Core triage pipeline (validation, Gemini triage, deterministic routing, execution, JSON persistence)
- [x] **Step 2:** Pluggable RAG (`ContextRetriever`, `LocalDocRetriever`, baseline comparison)
- [x] **Step 3:** Multi-turn state & clarification handling (`submitClarification`, state guards, audit history)
- [x] **Step 4:** Hardening & evals (`maxRetries`, `AbortSignal.timeout`, typed errors, automated eval suite)
- [x] **Step 5:** Repo polish & documentation (`README.md`, `.gitignore`, `package.json` scripts)
- [ ] **Future:** Optional `maxTurnCount` auto-escalation guardrail, HTTP/webhook wrapper, vector retriever implementation