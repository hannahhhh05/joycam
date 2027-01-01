"""Small transparent coder that tags participant words with the subject they mention."""
import re

TOPICS = {
    "cost": r"deliver|shipping|postage|handling|fee|\bcosts?\b|charge|expensive|total|budget|price",
    "account": r"account|sign ?up|register|log ?in|password|guest|email me",
    "find": r"\bfind\b|where (is|was|are|do|did)|couldn'?t see|can'?t see|looking for (the|a) (button|way|checkout)|next step|hidden|scroll|check ?out button",
    "label": r"\blabel|menu|\bmeans?\b|what does|gather|glow|\brest\b|your edit|confusing name|category|categories",
    "feedback": r"did (it|that) work|nothing happened|no(t)? (response|feedback|confirm)|didn'?t (do|change|respond|know if|seem)|added twice|was it added|if it (was )?(added|worked)|went through",
    "filter": r"filter|tier|refine|in rotation|sort",
    "validation": r"error|invalid|e-?04|format|reject|phone|postcode|what('s| is) wrong|accept",
    "none": r"just (looking|browsing|curious|checking)|no reason|nothing( really)?$|by accident|accident|mis-?click",
}
_COMPILED = {k: re.compile(v, re.I) for k, v in TOPICS.items()}


def code_topics(text: str) -> list[str]:
    return [k for k, rx in _COMPILED.items() if rx.search(text or "")]


def is_question(text: str) -> bool:
    return bool(re.search(r"\?|^(where|why|how|what|did|does|is there|which)\b", (text or "").strip(), re.I))
