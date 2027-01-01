# JoyCam

JoyCam is a research agent that works like a debugger for user experience. It records how people use a product, finds where they struggle, weighs competing explanations, writes a change to the interface code and runs a controlled experiment to see whether the change helped.

**Live demo: https://hannahhhh05.github.io/joycam/**

- [Try it on yourself](https://hannahhhh05.github.io/joycam/try). It takes about two minutes and needs no account or camera.
- [Explore the sample study](https://hannahhhh05.github.io/joycam/app). Its participants are simulated, and it is labelled that way throughout.

## How it works

```mermaid
flowchart LR
  O[Observe] --> D[Detect] --> I[Investigate] --> H[Hypothesise] --> G[Generate] --> A{Human approval} --> E[Experiment] --> V[Evaluate] --> R[Refine]
  R --> G
  A -- reject --> G
  I -. thin evidence .-> O
```

| Step | What happens | Code |
| --- | --- | --- |
| Observe | Clicks, scrolling, page changes, form errors, screen recording (rrweb), optional head pose (MediaPipe) and optional speech share one session clock | [tracker.ts](web/src/shop/tracker.ts), [vision.ts](web/src/lib/vision.ts) |
| Detect | Eleven deterministic rules produce friction events with evidence, severity and several possible readings | [detection.py](backend/joycam/detection.py) |
| Interview | Asks neutral questions about what it saw, with cooldowns, limits, postponing and skipping | [interviewer.py](backend/joycam/interviewer.py) |
| Investigate, hypothesise | Builds a numbered evidence catalogue, then scores rival explanations for and against, including "this is not a problem" | [evidence.py](backend/joycam/evidence.py), [families.py](backend/joycam/agent/families.py) |
| Generate | Reads one allowed React component, edits it, checks the source, then compiles and exercises it in a sealed iframe | [sandbox](backend/joycam/sandbox/__init__.py), [runtime.ts](web/src/shop/runtime.ts) |
| Experiment, evaluate | Permuted-block randomisation, sticky assignment, fixed sample size, Fisher exact, Welch t, Wilson and Newcombe intervals, effect sizes, Holm correction | [stats.py](backend/joycam/stats.py) |

[docs/architecture.md](docs/architecture.md) covers the design decisions, the security model and the data model.

## One backend, two places to run it

The backend is FastAPI, SQLAlchemy and Pydantic. The same code runs:

- **In the visitor's browser** (the public demo), through Pyodide in a shared worker with SQLite saved to IndexedDB. There is no server to pay for, and sessions never leave the device.
- **On a server**, with PostgreSQL, a WebSocket event stream, Claude and GitHub pull requests. Use this for real studies with several participants.

| | Public demo | Server |
| --- | --- | --- |
| Reasoning | Transparent rules | Claude, falling back to the rules |
| Code changes | A fixed library of 13 edits, applied to the real source | Written by Claude, same checks |
| Participants | One browser | Anyone with the link |
| Pull requests | Patch download | Opened through the GitHub API |

The interface always shows which engine produced a result.

## Run it

You need Node 22+ and, for the server, Python 3.12+.

```bash
cd web
npm install
npm run dev          # the browser version, at http://localhost:5173
```

As a server:

```bash
cd backend
python -m venv .venv && . .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn joycam.main:app --port 8000
# in a second terminal
cd web && VITE_RUNTIME=server npm run dev        # PowerShell: $env:VITE_RUNTIME='server'; npm run dev
```

Or with Docker: `docker build -t joycam . && docker run -p 8000:8000 --env-file .env joycam`. [.env.example](.env.example) lists every setting. **Set `JOYCAM_ADMIN_TOKEN` on any server other people can reach.** [render.yaml](render.yaml) deploys the server and a database to Render, and is untested.

## Tests

```bash
cd backend && pytest         # detection, statistics (checked against SciPy), sandbox, API, the whole loop, Claude engine with a stand-in API
cd web && npm test           # camera observations, component compiler
cd web && npm run build && npx vite preview --port 4317
node scripts/e2e.mjs         # a scripted participant walks the whole public demo in Chrome
```

The workflow in [ci.yml](.github/workflows/ci.yml) runs all of this on every push, with the backend on both SQLite and PostgreSQL, and builds and starts the Docker image.

## Publish the demo

`cd web && npm run deploy` builds the browser version and pushes it to the `gh-pages` branch, which GitHub Pages serves. Run the tests first.

## Limits

- Studies run on the bundled shop. Recording another site would need the tracker packaged as a script, which is not built.
- The Claude engine is tested against a stand-in for the API, not yet against the live one.
- Camera observations cover head turns, distance, brow position and leaving the frame. They are notes beside behaviour: they never create a finding or change its weight.
- Confidence scores come from hand-set weights. They rank explanations and are not calibrated probabilities.
- Voice uses the browser's own speech recognition, so Chrome and Edge send audio to their providers. The consent screen says so.
- In the browser version, clearing site data deletes your studies. Export them first.
