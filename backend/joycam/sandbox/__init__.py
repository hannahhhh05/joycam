"""Restricted workspace for generated code.

The agent can read and propose edits to the files listed in COMPONENTS, and nothing else. Proposed code is
checked here statically, then compiled and exercised inside an opaque-origin iframe in the browser. It is
never executed on the server.
"""
import difflib
import re
from pathlib import Path

ROOT = Path(__file__).parent / "components"

COMPONENTS = {
    "Nav.jsx": {"page": "shop", "role": "Header menu, search and cart link"},
    "Filters.jsx": {"page": "shop", "role": "Price and stock filters on the product list"},
    "ProductInfo.jsx": {"page": "product", "role": "Name, price and description on the product page"},
    "AddToCart.jsx": {"page": "product", "role": "Add to cart control on the product page"},
    "CartSummary.jsx": {"page": "cart", "role": "Subtotal, notes and checkout control in the cart"},
    "AccountGate.jsx": {"page": "account", "role": "Account step between cart and checkout"},
    "CheckoutForm.jsx": {"page": "checkout", "role": "Delivery form and place order control"},
    "OrderSummary.jsx": {"page": "checkout", "role": "Cost breakdown at checkout"},
}
ALLOWED_IMPORTS = {"react", "@shop/kit"}
MAX_BYTES = 12_000
BANNED = {
    "network access": r"\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b",
    "global objects": r"\b(window|document|globalThis|self|parent|top|frames|navigator|location|history|opener)\b(?=\s*[.\[])",
    "storage": r"\b(localStorage|sessionStorage|indexedDB|cookie|caches)\b",
    "dynamic code": r"\beval\b|\bnew\s+Function\b|\bFunction\s*\(|\bimport\s*\(|\brequire\s*\(|\bconstructor\b|__proto__",
    "raw HTML": r"dangerouslySetInnerHTML|innerHTML|<\s*(script|iframe|object|embed|link|style|base|meta)\b",
    "external URLs": r"https?://|javascript:",
}


class SandboxError(ValueError):
    pass


def read_component(name: str) -> str:
    if name not in COMPONENTS:
        raise SandboxError(f"{name} is outside the editable workspace")
    return (ROOT / name).read_text(encoding="utf-8").replace("\r\n", "\n")


def apply_edits(source: str, edits: list[tuple[str, str]]) -> str:
    for find, replace in edits:
        count = source.count(find)
        if not find or count != 1:
            raise SandboxError(f"Edit target matched {count} times, expected exactly 1: {find[:60]!r}")
        source = source.replace(find, replace)
    return source


def make_diff(name: str, before: str, after: str) -> str:
    return "".join(difflib.unified_diff(before.splitlines(True), after.splitlines(True), f"a/{name}", f"b/{name}"))


def static_checks(name: str, before: str, after: str) -> list[dict]:
    def check(label, ok, detail=""):
        return {"name": label, "stage": "static", "pass": bool(ok), "detail": "" if ok else detail}

    imports = set(re.findall(r"""(?:from|import)\s*['"]([^'"]+)['"]""", after))
    ids = lambda src: set(re.findall(r'data-jc="([^"]+)"', src))
    primary = {i for i in ids(before) if i in {"add-button", "checkout-button", "account-continue", "place-order", "nav-cart"}}
    lost = primary - ids(after)
    found = [label for label, rx in BANNED.items() if re.search(rx, after)]
    return [
        check("Edits one allowed file", name in COMPONENTS, f"{name} is not editable"),
        check("Changes the source", before != after, "No change was made"),
        check("Within size limit", len(after.encode()) <= MAX_BYTES, "File too large"),
        check("Exports one component", len(re.findall(r"export default function [A-Z]\w*", after)) == 1, "Needs exactly one default export"),
        check("Imports only the shop kit and React", imports <= ALLOWED_IMPORTS, f"Blocked imports: {', '.join(sorted(imports - ALLOWED_IMPORTS))}"),
        check("No network, storage, globals or raw HTML", not found, f"Found: {', '.join(found)}"),
        check("Keeps measured controls", not lost, f"Removed: {', '.join(sorted(lost))}"),
    ]
