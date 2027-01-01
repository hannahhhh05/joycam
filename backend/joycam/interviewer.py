"""Context-aware research interviewer: when to speak, what to ask and how to follow up."""
from .detection import page_name
from .topics import code_topics

DEFAULTS = {"interview_mode": "live", "cooldown_s": 40, "max_questions": 3, "min_severity": 2}
# Asking mid-struggle with a form error would get in the way, so those wait for the end.
LIVE_KINDS = {"no_response", "rage_click", "revisit", "pogo", "menu_hopping", "pause_then_back", "dead_click", "undo"}

QUESTIONS = {
    "no_response": "I noticed you used {label} {n} times. What were you expecting to see?",
    "rage_click": "I noticed several quick clicks on {label}. What were you expecting to happen?",
    "revisit": "I noticed you went back to the {page} more than once. What were you looking for?",
    "pogo": "You opened {label} and then went back. What were you hoping to find there?",
    "menu_hopping": "You opened a few menu links in a row. What were you looking for?",
    "pause_then_back": "I noticed you went back from the {page}. What were you thinking about at that point?",
    "dead_click": "I noticed you clicked on {label}. What did you expect it to do?",
    "undo": "You turned on {label} and then turned it off. What were you trying to do?",
    "scroll_hunt": "You spent some time scrolling the {page}. What were you looking for?",
    "validation_loop": "I noticed {label} needed a few tries. How did you work out what to enter?",
    "abandon": "You stopped at the {page}. What led to that decision?",
}
FOLLOW_UPS = {
    "cost": "What did you expect to see about cost, and where did you look for it?",
    "account": "How did that affect whether you wanted to continue?",
    "find": "Where on the page did you expect it to be?",
    "label": "What would you have called it?",
    "feedback": "How did you decide whether it had worked?",
    "filter": "What did you think that option would do?",
    "validation": "What would have helped you at that moment?",
}
GENERAL = "Was there any moment where the site did something you did not expect? What happened?"


def settings_for(study_settings: dict) -> dict:
    return {**DEFAULTS, **{k: v for k, v in (study_settings or {}).items() if k in DEFAULTS and v is not None}}


def phrase(friction: dict) -> str:
    if friction["kind"] == "undo" and not friction["component"].startswith("filter"):
        return "You added an item and then took one out. What happened there?"
    template = QUESTIONS.get(friction["kind"], GENERAL)
    label = friction["label"]
    label = label if label.startswith(('"', "the ")) else f"the {label[0].lower()}{label[1:]}"
    return template.format(label=label, page=page_name(friction["page"]), n=len(friction["event_ids"]))


def should_interrupt(settings: dict, frictions: list[dict], asked: list[dict], now_ms: int) -> dict | None:
    """Pick at most one friction event worth interrupting for, or None."""
    if settings["interview_mode"] != "live":
        return None
    live = [q for q in asked if q["mode"] == "live" and not q["parent_id"]]
    if len(live) >= settings["max_questions"]:
        return None
    if any(q["status"] == "asked" for q in asked):
        return None
    if live and now_ms - max(q["t"] for q in live) < settings["cooldown_s"] * 1000:
        return None
    covered = {q["friction_id"] for q in asked}
    spots = {(q["page"], q["component"]) for q in live}
    options = [f for f in frictions if f["kind"] in LIVE_KINDS and f["severity"] >= settings["min_severity"]
               and f["id"] not in covered and (f["page"], f["component"]) not in spots and now_ms - f["t_end"] < 20000]
    return max(options, key=lambda f: (f["severity"], f["confidence"], f["t_end"]), default=None)


def follow_up(answer: str, depth: int) -> str | None:
    if depth >= 1 or len(answer.split()) < 3:
        return None
    return next((FOLLOW_UPS[t] for t in code_topics(answer) if t in FOLLOW_UPS), None)


def post_task_candidates(frictions: list[dict], asked: list[dict], limit: int = 2) -> list[dict]:
    covered = {q["friction_id"] for q in asked if q["status"] != "postponed"}
    spots, out = set(), []
    for f in sorted(frictions, key=lambda f: (-f["severity"], -f["confidence"])):
        if f["id"] in covered or f["kind"] == "verbal" or (f["page"], f["component"]) in spots:
            continue
        spots.add((f["page"], f["component"]))
        out.append(f)
    return out[:limit]
