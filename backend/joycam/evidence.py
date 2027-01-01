"""Turns recorded sessions into a numbered evidence catalogue.

Each item keeps its provenance: `observed` (behaviour), `reported` (the participant's own words)
or `visual` (camera observations, supplementary only). AI interpretation never enters the catalogue.
Every item points to a session and a time so the interface can open the replay at that moment.
"""
from .detection import page_name, page_visits


def _item(tag, kind, session_id, t, page, component, text, **extra):
    return {"tag": tag, "type": kind, "session_id": session_id, "t": int(t), "page": page, "component": component, "text": text, **extra}


def session_evidence(session: dict, events: list[dict], frictions: list[dict], interviews: list[dict]) -> list[dict]:
    sid, out = session["id"], []
    for f in frictions:
        kind = "reported" if f["kind"] == "verbal" else "observed"
        extra = {"friction_id": f.get("id"), "severity": f["severity"]}
        if f["kind"] == "verbal":
            from .topics import code_topics
            extra["topics"] = code_topics(f["observation"])
        out.append(_item(f["kind"], kind, sid, f["t"], f["page"], f["component"], f["observation"], **extra))
        out += [_item("visual", "visual", sid, v["t"], f["page"], f["component"], v["text"]) for v in f["visual"][:1]]
    for i in interviews:
        if i["status"] == "answered" and i["answer"]:
            out.append(_item("answer", "reported", sid, i["t"], i["page"], i["component"],
                             f"Asked \u201c{i['question']}\u201d, answered: \u201c{i['answer']}\u201d",
                             topics=i["topics"], interview_id=i["id"]))
    out += _smooth_progress(sid, session, events, frictions)
    return out


def _smooth_progress(sid, session, events, frictions):
    """Evidence that something worked. Without it, hypotheses could only ever be confirmed."""
    out = []
    trouble = {(f["page"], f["kind"]) for f in frictions}
    visits = page_visits(events)
    for i, v in enumerate(visits):
        inside = [e for e in events if v["start"] <= e["t"] <= v["end"]]
        nxt = visits[i + 1]["page"] if i + 1 < len(visits) else None
        first_primary = next((e for e in inside if e["type"] == "click" and e["data"].get("role") == "primary"), None)
        if first_primary and v["page"] in ("cart", "product") and first_primary["t"] - v["start"] < 7000 and (v["page"], "scroll_hunt") not in trouble:
            out.append(_item("quick_primary", "observed", sid, first_primary["t"], v["page"], first_primary["component"],
                             f"Used {first_primary['data'].get('label', 'the main control')} after {(first_primary['t'] - v['start']) / 1000:.0f}s."))
        price = next((e for e in inside if e["type"] == "seen" and e["data"].get("role") == "price"), None)
        order = ["shop", "product", "cart", "account", "checkout", "done"]
        if price and v["page"] in order:
            forward = nxt in order and order.index(nxt) > order.index(v["page"])
            if forward:
                out.append(_item("price_then_forward", "observed", sid, price["t"], v["page"], price["component"],
                                 f"Saw {price['data'].get('label', 'the price').lower()} and carried on to the {page_name(nxt)}."))
            elif v["page"] in ("cart", "checkout"):
                ended = nxt is None and session["status"] != "completed"
                out.append(_item("price_then_exit", "observed", sid, price["t"], v["page"], price["component"],
                                 f"Saw {price['data'].get('label', 'the price').lower()}, then " + ("left the task." if ended else f"went back to the {page_name(nxt)}.")
                                 )) if (ended or nxt) else None
        if v["page"] == "account" and nxt == "checkout" and v["end"] - v["start"] < 15000:
            out.append(_item("gate_passed", "observed", sid, v["end"], "account", "account-gate",
                             f"Got through the account step in {(v['end'] - v['start']) / 1000:.0f}s."))
        if v["page"] == "checkout" and nxt == "done" and not any(e["type"] == "validation" for e in inside):
            out.append(_item("valid_first_time", "observed", sid, v["end"], "checkout", "checkout-form", "Completed the form without an error."))
    kept = [e for e in events if e["type"] == "action" and e["data"].get("name") == "filter_on"]
    if kept and not any(f["kind"] == "undo" and f["component"].startswith("filter") for f in frictions):
        out.append(_item("filter_kept", "observed", sid, kept[0]["t"], "shop", kept[0]["component"], "Used a filter and kept it on."))
    adds = [e for e in events if e["type"] == "action" and e["data"].get("name") == "add_to_cart"]
    if len(adds) == 1 and ("product", "no_response") not in trouble and ("product", "rage_click") not in trouble:
        out.append(_item("single_add", "observed", sid, adds[0]["t"], "product", "add-button", "Added the item once and moved on."))
    if session["status"] == "completed":
        out.append(_item("completed", "observed", sid, session["duration_ms"], "done", "", f"Finished the task in {session['duration_ms'] / 1000:.0f}s"
                         + (f" and rated ease {session['ease']}/7." if session.get("ease") else ".")))
    return [o for o in out if o]


def number(items: list[dict]) -> list[dict]:
    return [{**it, "eid": f"E{i + 1}"} for i, it in enumerate(items)]
