"""Hypothesis families used by the rule-based research engine.

A family is a *generic* usability explanation with the evidence that would raise or lower belief in it.
Nothing here says which problem the demo shop has: a family only becomes a hypothesis when the
catalogue contains matching evidence.
"""

# weight > 0 supports, < 0 contradicts. Keys are evidence tags; "say:x" means the participant mentioned topic x.
FAMILIES = {
    "discoverability": {
        "pages": ["cart", "product", "account", "checkout"],
        "statement": "People cannot easily find the control that moves them forward from the {page}.",
        "weights": {"scroll_hunt": 1.0, "say:find": 1.0, "dead_click": 0.3, "quick_primary": -0.8},
        "validation": "Move the main control into the first screen and give it button styling. If completion and time to reach the next step do not improve, this explanation is wrong.",
    },
    "unexpected_cost": {
        "pages": ["cart", "checkout", "product"],
        "statement": "People hesitate on the {page} because the full cost is unclear or higher than expected.",
        "weights": {"say:cost": 1.0, "price_then_exit": 0.6, "pause_then_back": 0.4, "price_then_forward": -0.5},
        "validation": "State delivery and handling earlier. If people still leave after seeing the total, price itself (not surprise) is the likelier cause.",
    },
    "account_barrier": {
        "pages": ["account"],
        "statement": "Having to create an account stops people who only want to buy once.",
        "weights": {"say:account": 1.0, "abandon": 0.8, "validation_loop": 0.3, "pause_then_back": 0.5, "gate_passed": -0.6},
        "validation": "Offer a guest route. If people still leave at this step, the barrier is something else on the page.",
    },
    "label_ambiguity": {
        "pages": ["shop"],
        "statement": "Menu labels do not tell people what they will find behind them.",
        "weights": {"pogo": 0.9, "menu_hopping": 0.9, "say:label": 1.0},
        "validation": "Replace the labels with plain category names. If people still hop between sections, the range itself may be the issue.",
    },
    "missing_feedback": {
        "pages": ["product"],
        "statement": "People cannot tell whether their action on the {page} worked.",
        "weights": {"no_response": 1.0, "rage_click": 1.0, "undo": 0.6, "say:feedback": 1.0, "single_add": -0.5},
        "validation": "Confirm the action on the control itself. If repeat clicks continue, people may genuinely want more than one.",
    },
    "filter_semantics": {
        "pages": ["shop"],
        "statement": "Filter names do not explain what they filter.",
        "weights": {"undo": 0.9, "say:filter": 1.0, "filter_kept": -0.5},
        "validation": "Show the actual price range in each filter. If reversals continue, people may simply be exploring.",
    },
    "validation_message": {
        "pages": ["checkout", "account"],
        "statement": "Form errors do not tell people what to change.",
        "weights": {"validation_loop": 1.0, "say:validation": 1.0, "valid_first_time": -0.6},
        "validation": "Name the field and the accepted format next to it. If repeat errors continue, the rule itself may be too strict.",
    },
    "exploration": {
        "pages": ["shop", "product", "cart", "account", "checkout"],
        "statement": "This is ordinary browsing on the {page}, not a usability problem.",
        "weights": {"say:none": 1.0, "completed": 0.35, "abandon": -0.8, "say:difficulty": -0.8},
        "validation": "Collect more sessions. If the behaviour does not recur or has no effect on completion, no change is needed.",
    },
}

DIFFICULTY = {"cost", "account", "find", "label", "feedback", "filter", "validation"}


def weigh(family: str, item: dict) -> float:
    """Signed weight of one evidence item for a family. Visual items always weigh zero."""
    weights = FAMILIES[family]["weights"]
    if item["type"] == "visual":
        return 0.0
    if "topics" in item:
        topics = set(item["topics"])
        if family == "exploration":
            if topics & DIFFICULTY:
                return weights["say:difficulty"]
            return weights["say:none"] if topics == {"none"} else 0.0
        return max((weights.get(f"say:{t}", 0.0) for t in topics), default=0.0)
    if item["tag"] == "undo" and family == "filter_semantics" and not item["component"].startswith("filter"):
        return 0.0
    if item["tag"] == "undo" and family == "missing_feedback" and item["component"].startswith("filter"):
        return 0.0
    return weights.get(item["tag"], 0.0)


# How much certainty a given number of sessions can justify, whatever the signals say.
def confidence_cap(n_sessions: int) -> float:
    return {0: 0.0, 1: 0.45, 2: 0.6, 3: 0.72, 4: 0.78}.get(n_sessions, 0.88)


def band(conf: float, n_sessions: int) -> str:
    if n_sessions < 2:
        return "insufficient"
    return "low" if conf < 0.45 else "moderate" if conf < 0.7 else "high"


def score(family: str, items: list[dict]) -> dict:
    """Combine evidence per session first, so one noisy session cannot outvote several quiet ones."""
    support, contra, per_session = [], [], {}
    for it in items:
        w = weigh(family, it)
        if w == 0:
            continue
        (support if w > 0 else contra).append((w, it))
        plus, minus = per_session.get(it["session_id"], (0.0, 0.0))
        per_session[it["session_id"]] = (max(plus, w), minus) if w > 0 else (plus, max(minus, -w))
    s = sum(p for p, _ in per_session.values())
    c = sum(m for _, m in per_session.values())
    n_support = len({it["session_id"] for _, it in support})
    conf = min((0.5 + s) / (1.5 + s + c), confidence_cap(n_support)) if support else 0.0
    order = lambda pairs: [it["eid"] for _, it in sorted(pairs, key=lambda p: -abs(p[0]))]
    return {"confidence": round(conf, 2), "n_sessions": n_support, "supporting": order(support), "contradicting": order(contra)}
