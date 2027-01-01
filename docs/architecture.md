# Architecture

```mermaid
flowchart TB
  subgraph page[Web app, React]
    UI[Research platform] --- LS[Live session]
    LS --- CAM[Head pose, MediaPipe, on device]
    LS --- MIC[Speech to text]
  end
  subgraph frame[Opaque-origin iframe]
    SHOP[Demo shop] --- RT[Component compiler] 
    SHOP --- TR[Tracker and rrweb]
  end
  TR -- postMessage --> LS
  LS -- batches, HTTP or WebSocket --> API
  UI --> API
  subgraph backend[FastAPI, in a shared worker or on a server]
    API --> ING[Ingest and detection] --> DB[(SQLite or PostgreSQL)]
    API --> AG[Agent state machine] --> DB
    AG --> RULES[Rule-based engine]
    AG --> CL[Claude engine, server only]
    AG --> SB[Sandbox: 8 readable files]
    AG --> ST[Statistics]
  end
```

## Decisions

**Python in the browser.** The demo had to be free, always on and private. Running the real backend in Pyodide meets all three without a second implementation. The cost is a few seconds of download on the first visit, so the shop opens immediately and buffers events until the engine is ready. Everything in the backend that this runtime cannot do (threads, native database drivers, the Anthropic SDK) is kept in server-only modules.

**No LangGraph.** The loop is ten named states with one transition each. `Agent.advance` runs one and logs each tool call with input, output, duration and tokens. A run can always be resumed from the database.

**No OpenCV.** MediaPipe already returns a head-pose matrix, so solving for pose again would add a large download for the same number.

**Statistics without SciPy.** SciPy would add about 30 MB to the browser download. The few functions needed are written out and compared with SciPy in the tests.

## Evidence rules

1. Each evidence item is `observed`, `reported` or `visual`, and points to a session and a time. AI output is never stored as evidence.
2. Inactivity alone is never friction. It counts only when followed by going back.
3. Camera notes carry zero weight in scoring.
4. Evidence is combined per session first, so one chaotic session cannot outvote several calm ones.
5. Confidence is capped by the number of supporting sessions: 45% for one, 60% for two, 88% at most before an experiment.
6. Claude must cite evidence ids. A hypothesis whose citations do not exist is discarded, and the caps above still apply.
7. Below the study's minimum number of affected sessions, the agent stops and asks for more.

## Generated code

Generated code is treated as hostile.

| Layer | What it stops |
| --- | --- |
| Readable and writable files are an allowlist of eight components | Reaching anything else in the project |
| Edits must match the source exactly once | Silent or partial changes |
| Source checks: imports, size, one export, no network, storage, globals, raw HTML or URLs, measured controls still present | Most unsafe code, and changes that would break measurement |
| Compiled with browser globals shadowed | Casual access to `window` and similar |
| Iframe with `sandbox="allow-scripts allow-forms"` and no `allow-same-origin` | Access to the page, its storage or the session token |
| Content Security Policy on the frame | Network requests, remote images, form posts |
| Browser run: list, filter, add, cart, account, order | Changes that break the shop |
| Human approval, enforced by the API | Anything reaching participants unseen |

The source checks are pattern matching and could be evaded. The iframe and its policy are the real boundary. Nothing generated ever runs on the server.

The browser checks are reported by the researcher's own browser, so they guard against mistakes and not against a dishonest researcher.

## Experiments

The sample size is fixed when an experiment starts. Until every version reaches it, the API returns no p values and the verdict is `insufficient`. Each person counts once, in the version they were assigned. The primary metric decides, with Holm correction across versions. Everything else is labelled exploratory.

## Data model

`studies` own `sessions`, `findings`, `hypotheses`, `variants`, `experiments`, `agent_runs` and `agent_steps`. `sessions` own `events`, `replay_chunks`, `friction_events` and `interviews`. Deleting a session or study removes everything under it. Sessions past the study's retention period are deleted when the backend starts.

## Sample study

`scripts/make-sample.mjs` records it. Scripted participants operate the real shop in Chrome with a mouse and keyboard, so the recordings, events and detected friction are real output of the system. The habits behind them (patience, willingness to create an account and so on) are numbers someone chose, so the results say nothing about people. The experiment's size was fixed before the run.
