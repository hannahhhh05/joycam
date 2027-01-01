"""Rule-based friction detection over a single session's event stream.

Every rule reads recorded events and returns what was observed, the event ids that
prove it, and several possible interpretations. Two principles are enforced here:

* inactivity on its own is never friction (it needs a backward move or an exit after it);
* visual signals never create a friction event, they can only annotate one.
"""
from collections import defaultdict

from .topics import code_topics, is_question

PAGE_NAMES = {
    "shop": "product list", "product": "product page", "cart": "cart",
    "account": "account step", "checkout": "checkout", "done": "confirmation",
}


def page_name(page: str) -> str:
    return PAGE_NAMES.get(page, page or "page")


def _label(e: dict) -> str:
    return e["data"].get("label") or e["component"].replace("-", " ") or page_name(e["page"])


def _friction(kind, events, severity, confidence, observation, interpretations, *, page=None, component=None, label=None):
    first, last = events[0], events[-1]
    return {
        "kind": kind, "t": first["t"], "t_end": last["t"],
        "page": page if page is not None else first["page"],
        "component": component if component is not None else first["component"],
        "label": label or _label(first),
        "severity": severity, "confidence": round(confidence, 2),
        "observation": observation, "interpretations": interpretations,
        "event_ids": [e["id"] for e in events], "visual": [],
    }


def page_visits(events: list[dict], end_t: int | None = None) -> list[dict]:
    """Consecutive page views as {page, key, start, end, event}. key separates e.g. two product pages."""
    views = [e for e in events if e["type"] == "page"]
    last_t = end_t if end_t is not None else (events[-1]["t"] if events else 0)
    out = []
    for i, e in enumerate(views):
        end = views[i + 1]["t"] if i + 1 < len(views) else last_t
        out.append({"page": e["page"], "key": e["data"].get("key", e["page"]), "start": e["t"], "end": end, "event": e})
    return out


def _clicks(events):
    return [e for e in events if e["type"] == "click"]


def rage_clicks(events):
    out, clicks, i = [], _clicks(events), 0
    while i < len(clicks):
        group = [clicks[i]]
        j = i + 1
        while j < len(clicks) and clicks[j]["t"] - group[-1]["t"] <= 700 and clicks[j]["component"] == clicks[i]["component"] \
                and abs(clicks[j]["data"].get("x", 0) - clicks[i]["data"].get("x", 0)) < 30 \
                and abs(clicks[j]["data"].get("y", 0) - clicks[i]["data"].get("y", 0)) < 30:
            group.append(clicks[j])
            j += 1
        # Fast repeated clicks on a working stepper are normal use, so require at least one click that did nothing.
        if len(group) >= 3 and any(not c["data"].get("effect") for c in group):
            span = (group[-1]["t"] - group[0]["t"]) / 1000
            out.append(_friction("rage_click", group, 3, 0.8,
                                 f"{len(group)} clicks on {_label(group[0])} within {span:.1f}s.",
                                 ["The control did not appear to respond", "The person expected something clickable here", "Accidental multiple clicks"]))
        i = j
    return out


def dead_clicks(events):
    groups = defaultdict(list)
    for c in _clicks(events):
        if not c["data"].get("interactive"):
            groups[(c["page"], c["component"])].append(c)
    out = []
    for group in groups.values():
        n = len(group)
        if n >= 2:
            out.append(_friction("dead_click", group, 2, min(0.45 + 0.1 * n, 0.8),
                                 f"{n} clicks on {_label(group[0])}, which is not interactive.",
                                 ["It looks clickable", "The person was searching for a control", "Idle clicking while reading"]))
    return out


def no_response_clicks(events):
    """The same working control clicked again after the first click changed nothing on screen."""
    out, run = [], []

    def flush():
        if len(run) >= 2:
            out.append(_friction("no_response", list(run), 2 if len(run) < 4 else 3, min(0.5 + 0.12 * len(run), 0.9),
                                 f"{_label(run[0])} was clicked {len(run)} times; the page showed no visible change.",
                                 ["Nothing confirmed that the action worked", "The person wanted to do it more than once", "The page was slow to respond"]))

    for e in events:
        if e["type"] == "page":
            flush()
            run = []
        elif e["type"] == "click" and e["data"].get("interactive"):
            silent = not e["data"].get("effect")
            if silent and run and run[-1]["component"] == e["component"] and e["t"] - run[-1]["t"] < 15000:
                run.append(e)
            else:
                flush()
                run = [e] if silent else []
    flush()
    return out


def backtracks(events):
    """Short visits that end by going back to where the person came from."""
    out, visits = [], page_visits(events)
    nav_by_page = {}
    last_click = None
    for e in events:
        if e["type"] == "click":
            last_click = e
        elif e["type"] == "page":
            nav_by_page[e["id"]] = last_click
    revisits = defaultdict(list)
    for i in range(1, len(visits) - 1):
        a, b, c = visits[i - 1], visits[i], visits[i + 1]
        dwell = b["end"] - b["start"]
        if a["key"] == c["key"] and a["key"] != b["key"]:
            revisits[(b["page"], c["page"])].append((b, c))
            source = nav_by_page.get(b["event"]["id"])
            if dwell < 12000 and source and source["data"].get("role") == "nav":
                out.append(_friction("pogo", [source, b["event"], c["event"]], 2, 0.6,
                                     f"Opened {_label(source)}, then went back after {dwell / 1000:.0f}s.",
                                     ["The destination was not what the label suggested", "A quick look around", "A mis-click"],
                                     page=source["page"], component=source["component"], label=_label(source)))
    for (page, back_to), pairs in revisits.items():
        if len(pairs) >= 2:
            evs = [e for b, c in pairs for e in (b["event"], c["event"])]
            out.append(_friction("revisit", evs, 2, 0.55,
                                 f"Moved between the {page_name(back_to)} and the {page_name(page)} {len(pairs)} times.",
                                 ["Looking for information missing from one page", "Comparing options", "Unsure which page moves the task forward"],
                                 page=page, component="", label=page_name(page)))
    return out


def unproductive_category(events):
    """Several departments opened in a row without opening a product: a sign the labels did not help."""
    out, run = [], []

    def flush():
        if len({e["component"] for e in run}) >= 2 and len(run) >= 2:
            names = ", ".join(dict.fromkeys(_label(e) for e in run))
            out.append(_friction("menu_hopping", list(run), 2, min(0.4 + 0.1 * len(run), 0.75),
                                 f"Opened {len(run)} menu links in a row without opening a product: {names}.",
                                 ["The menu labels did not say what is inside", "Browsing the range", "Nothing suitable was listed"]))

    for e in events:
        if e["type"] == "click" and e["data"].get("role") == "nav":
            if run and e["t"] - run[-1]["t"] > 20000:
                flush()
                run = []
            run.append(e)
        elif e["type"] == "page" and e["page"] != "shop":
            # Opening a product, the cart or the checkout ends the run; the click that got there is not part of it.
            if run and e["t"] - run[-1]["t"] < 800:
                run.pop()
            flush()
            run = []
    flush()
    return out


def hesitation_then_back(events):
    out, visits = [], page_visits(events)
    seen_order = []
    for i, v in enumerate(visits[:-1]):
        nxt = visits[i + 1]
        back = nxt["key"] in seen_order
        seen_order.append(v["key"])
        if not back:
            continue
        inside = [e for e in events if v["start"] <= e["t"] <= v["end"] and e["type"] in ("click", "scroll", "field", "page")]
        gap, at = 0, None
        for a, b in zip(inside, inside[1:] + [nxt["event"]]):
            if b["t"] - a["t"] > gap:
                gap, at = b["t"] - a["t"], a
        if gap >= 7000 and at:
            seen = [e for e in events if e["type"] == "seen" and v["start"] <= e["t"] <= v["end"] and e["data"].get("role") == "price"]
            out.append(_friction("pause_then_back", [at, *seen[:1], nxt["event"]], 2, 0.5,
                                 f"Paused {gap / 1000:.0f}s on the {page_name(v['page'])}, then went back to the {page_name(nxt['page'])}.",
                                 ["Something on the page raised a doubt", "Information was missing", "The person was distracted"],
                                 page=v["page"], component=seen[0]["component"] if seen else "", label=_label(seen[0]) if seen else page_name(v["page"])))
    return out


def scroll_hunting(events):
    """A long time and several changes of scroll direction before the page's main control was used (or never used)."""
    out = []
    for v in page_visits(events):
        inside = [e for e in events if v["start"] <= e["t"] <= v["end"]]
        scrolls = [e for e in inside if e["type"] == "scroll"]
        primary = next((e for e in inside if e["type"] == "click" and e["data"].get("role") == "primary"), None)
        until = primary["t"] if primary else v["end"]
        before = [e for e in scrolls if e["t"] <= until]
        flips, last_dir = 0, 0
        for a, b in zip(before, before[1:]):
            d = (b["data"].get("y", 0) > a["data"].get("y", 0)) - (b["data"].get("y", 0) < a["data"].get("y", 0))
            if d and last_dir and d != last_dir:
                flips += 1
            last_dir = d or last_dir
        waited = until - v["start"]
        depth = max((e["data"].get("depth", 0) for e in before), default=0)
        if waited >= 9000 and before and (flips >= 2 or depth >= 0.8) and v["page"] in ("cart", "account", "checkout", "product"):
            target = primary or next((e for e in inside if e["type"] == "seen" and e["data"].get("role") == "primary"), None)
            label = _label(target) if target else "the next step"
            ending = f"before using {label}" if primary else "and left without using the main control"
            out.append(_friction("scroll_hunt", [v["event"], *before[-3:], *([primary] if primary else [])], 2, 0.45 + min(flips, 3) * 0.1,
                                 f"Scrolled the {page_name(v['page'])} for {waited / 1000:.0f}s, down to {depth:.0%} of the page, {ending}.",
                                 ["The main control was hard to find", "Reading the page carefully", "Looking for other information"],
                                 page=v["page"], component=target["component"] if target else "", label=label))
    return out


def validation_loops(events):
    groups = defaultdict(list)
    for e in events:
        if e["type"] == "validation":
            groups[(e["page"], e["data"].get("field", ""))].append(e)
    out = []
    for (page, field), group in groups.items():
        if len(group) >= 2:
            out.append(_friction("validation_loop", group, 3 if len(group) >= 3 else 2, min(0.6 + 0.1 * len(group), 0.95),
                                 f"The {field} field was rejected {len(group)} times.",
                                 ["The error did not explain how to fix it", "The required format was not stated", "The person did not have the information"],
                                 label=f"{field} field"))
    return out


def undone_actions(events):
    """Something switched on and quickly off again, or an item removed right after being added."""
    out = []
    acts, used = [e for e in events if e["type"] == "action"], set()
    for i, a in enumerate(acts):
        name, key = a["data"].get("name"), a["data"].get("key")
        pair = {"filter_on": "filter_off", "add_to_cart": "remove_item"}.get(name)
        if not pair:
            continue
        undo = next((b for b in acts[i + 1:] if b["data"].get("name") == pair and b["data"].get("key") == key and b["id"] not in used), None)
        if undo and undo["t"] - a["t"] < (15000 if name == "filter_on" else 60000):
            used.add(undo["id"])
            what = f"Turned on the {_label(a)}, then turned it off" if name == "filter_on" else "Added an item, then took one out"
            out.append(_friction("undo", [a, undo], 1 if name == "filter_on" else 2, 0.5,
                                 f"{what} {(undo['t'] - a['t']) / 1000:.0f}s later.",
                                 ["The result was not what the label suggested", "Trying out options", "A mistake"] if name == "filter_on"
                                 else ["It had been added more times than intended", "A change of mind", "Checking the total"]))
    return out


def verbal_reports(events):
    out = []
    for e in events:
        if e["type"] == "speech" and (is_question(e["data"].get("text", "")) or code_topics(e["data"].get("text", ""))):
            out.append(_friction("verbal", [e], 2, 0.6, f"Said: \u201c{e['data']['text']}\u201d",
                                 ["A direct comment about this page", "Thinking aloud without difficulty", "A transcription error"]))
    return out


def abandonment(events):
    end = next((e for e in events if e["type"] == "task" and e["data"].get("status") == "abandoned"), None)
    if not end:
        return []
    visit = page_visits(events)[-1:] or [None]
    seen = [e for e in events if visit[0] and e["type"] == "seen" and e["t"] >= visit[0]["start"]]
    return [_friction("abandon", [*([visit[0]["event"]] if visit[0] else []), *seen[-2:], end], 3, 0.9,
                      f"Gave up on the task at the {page_name(end['page'])}.",
                      ["Something on this page stopped the person", "An earlier problem had already put them off", "They ran out of time or interest"],
                      page=end["page"], component="", label=page_name(end["page"]))]


RULES = [rage_clicks, dead_clicks, no_response_clicks, backtracks, unproductive_category, hesitation_then_back,
         scroll_hunting, validation_loops, undone_actions, verbal_reports, abandonment]


def annotate_visual(frictions, events):
    """Attach nearby visual observations as supplementary notes. They never raise severity or confidence."""
    visual = [e for e in events if e["type"] == "visual"]
    for f in frictions:
        near = [e for e in visual if f["t"] - 3000 <= e["t"] <= f["t_end"] + 3000]
        f["visual"] = [{"t": e["t"], "text": e["data"].get("text", "")} for e in near[:4] if e["data"].get("text")]
    return frictions


def detect(events: list[dict]) -> list[dict]:
    events = sorted(events, key=lambda e: (e["t"], e["id"]))
    found = [f for rule in RULES for f in rule(events)]
    # A rage click is already the stronger reading of the same silent clicks.
    rage = {(f["page"], f["component"]) for f in found if f["kind"] == "rage_click"}
    found = [f for f in found if not (f["kind"] in ("no_response", "dead_click") and (f["page"], f["component"]) in rage)]
    counts = defaultdict(int)
    for f in sorted(found, key=lambda f: f["t"]):
        base = f"{f['kind']}|{f['page']}|{f['component']}|{f['label'][:40]}"
        f["signature"] = f"{base}|{counts[base]}"
        counts[base] += 1
    return annotate_visual(sorted(found, key=lambda f: f["t"]), events)


def session_metrics(events: list[dict], status: str, duration_ms: int, ease: int | None) -> dict:
    clicks = _clicks(events)
    frictions = detect(events)
    return {
        "completion": 1 if status == "completed" else 0,
        "abandoned": 1 if status == "abandoned" else 0,
        "time_s": round(duration_ms / 1000, 1),
        "clicks": len(clicks),
        "wasted_clicks": sum(1 for c in clicks if not c["data"].get("interactive") or not c["data"].get("effect")),
        "nav_errors": sum(1 for f in frictions if f["kind"] in ("pogo", "revisit", "pause_then_back", "menu_hopping")),
        "validation_errors": sum(1 for e in events if e["type"] == "validation"),
        "help_requests": sum(1 for e in events if e["type"] == "help"),
        "ease": ease,
    }
