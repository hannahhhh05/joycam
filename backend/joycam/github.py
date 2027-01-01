"""Opens a pull request for an approved change. Server only; needs GITHUB_TOKEN and JOYCAM_GITHUB_REPO."""
import base64

import httpx

BASE_PATH = "backend/joycam/sandbox/components"


def body(variant: dict, hypothesis: dict, evidence: list[dict]) -> str:
    lines = "\n".join(f"- [{e['type']}] {e['text']}" for e in evidence[:12])
    return (f"**Hypothesis {hypothesis['code']}** ({hypothesis['band']} confidence, {hypothesis['n_sessions']} sessions)\n\n{hypothesis['statement']}\n\n"
            f"### What changed\n{variant['explanation']}\n\n### Evidence\n{lines}\n\n### How to falsify it\n{hypothesis['validation']}\n\n"
            "Opened by JoyCam after human approval. Passing checks show that the change works, not that it is easier to use.")


async def open_pull_request(token: str, repo: str, variant: dict, hypothesis: dict, evidence: list[dict], transport=None) -> str:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    async with httpx.AsyncClient(base_url=f"https://api.github.com/repos/{repo}", headers=headers, timeout=30, transport=transport) as gh:
        async def call(method, path, **kw):
            r = await gh.request(method, path, **kw)
            r.raise_for_status()
            return r.json()
        base = (await call("GET", ""))["default_branch"]
        sha = (await call("GET", f"/git/ref/heads/{base}"))["object"]["sha"]
        branch, path = f"joycam/{variant['id']}", f"{BASE_PATH}/{variant['file']}"
        await call("POST", "/git/refs", json={"ref": f"refs/heads/{branch}", "sha": sha})
        current = await call("GET", f"/contents/{path}", params={"ref": branch})
        await call("PUT", f"/contents/{path}", json={"message": variant["title"], "branch": branch, "sha": current["sha"],
                                                       "content": base64.b64encode(variant["after"].encode()).decode()})
        pr = await call("POST", "/pulls", json={"title": variant["title"], "head": branch, "base": base, "body": body(variant, hypothesis, evidence)})
        return pr["html_url"]
