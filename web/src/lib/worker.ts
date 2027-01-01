/** Runs the Python backend (FastAPI + SQLAlchemy + SQLite) in a worker, saved to IndexedDB. One instance serves every tab. */
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

type Call = { id: number; method: string; path: string; headers: string; body: string | null };
type Port = { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null };
let boot: Promise<(r: Call) => Promise<string>> | null = null;
const ports: Port[] = [];
let stage = 'Starting';
const report = (text: string) => { stage = text; ports.forEach((p) => p.postMessage({ stage: text })); };

async function start(base: string) {
  report('Downloading the research engine');
  const { loadPyodide } = await import(/* @vite-ignore */ PYODIDE + 'pyodide.mjs');
  const py = await loadPyodide({ indexURL: PYODIDE });
  report('Loading its libraries');
  const [, zip] = await Promise.all([
    py.loadPackage(['fastapi', 'sqlalchemy', 'pydantic'], { messageCallback: () => {} }),
    fetch(base + 'backend.zip').then((r) => { if (!r.ok) throw new Error('The engine files are missing'); return r.arrayBuffer(); }),
  ]);
  report('Opening your workspace');
  py.FS.mkdirTree('/data');
  py.FS.mount(py.FS.filesystems.IDBFS, {}, '/data');
  await new Promise<void>((ok, fail) => py.FS.syncfs(true, (e: unknown) => (e ? fail(e) : ok())));
  py.unpackArchive(zip, 'zip', { extractDir: '/app' });
  const handle = await py.runPythonAsync(`import sys\nsys.path.insert(0, '/app')\nfrom joycam.browser import handle\nhandle`);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving = false;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (saving) return save();
      saving = true;
      py.FS.syncfs(false, () => { saving = false; });
    }, 400);
  };
  let queue: Promise<unknown> = Promise.resolve();
  return (r: Call) => {
    const run = queue.then(async () => {
      const out: string = await handle(r.method, r.path, r.headers, r.body);
      if (r.method !== 'GET') save();
      return out;
    });
    queue = run.catch(() => {});
    return run;
  };
}

function connect(port: Port) {
  ports.push(port);
  port.postMessage({ stage });
  port.onmessage = async ({ data }: MessageEvent<Call & { base?: string }>) => {
    if (data.base) {
      boot ??= start(data.base);
      boot.then(() => port.postMessage({ ready: true }), (e) => { boot = null; port.postMessage({ failed: String(e?.message ?? e) }); });
      return;
    }
    try {
      port.postMessage({ id: data.id, response: await (await boot!)(data) });
    } catch (e) {
      port.postMessage({ id: data.id, error: String((e as Error).message ?? e) });
    }
  };
}

if ('onconnect' in self) (self as unknown as { onconnect: (e: MessageEvent) => void }).onconnect = (e) => connect(e.ports[0] as unknown as Port);
else connect(self as unknown as Port);
