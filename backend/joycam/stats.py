"""Two-group statistics in plain Python (no SciPy, so the same code runs in the browser build).

Checked against SciPy in tests/test_stats.py.
"""
import math
from statistics import NormalDist, fmean, variance

Z = NormalDist()


def wilson(k: int, n: int, alpha: float = 0.05) -> tuple[float, float]:
    if n == 0:
        return (0.0, 1.0)
    z = Z.inv_cdf(1 - alpha / 2)
    p, d = k / n, 1 + z * z / n
    mid = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, mid - half), min(1.0, mid + half))


def newcombe(k1: int, n1: int, k2: int, n2: int, alpha: float = 0.05) -> tuple[float, float]:
    """CI for p2 - p1 built from the two Wilson intervals; behaves well in small samples."""
    p1, p2 = k1 / n1, k2 / n2
    l1, u1 = wilson(k1, n1, alpha)
    l2, u2 = wilson(k2, n2, alpha)
    d = p2 - p1
    return (d - math.hypot(p2 - l2, u1 - p1), d + math.hypot(u2 - p2, p1 - l1))


def fisher_exact(k1: int, n1: int, k2: int, n2: int) -> float:
    """Two-sided Fisher exact p value."""
    total, hits = n1 + n2, k1 + k2
    denom = math.comb(total, hits)
    probs = [math.comb(n1, x) * math.comb(n2, hits - x) / denom for x in range(max(0, hits - n2), min(n1, hits) + 1)]
    observed = math.comb(n1, k1) * math.comb(n2, k2) / denom
    return min(1.0, sum(p for p in probs if p <= observed * (1 + 1e-9)))


def cohens_h(p1: float, p2: float) -> float:
    return 2 * math.asin(math.sqrt(p2)) - 2 * math.asin(math.sqrt(p1))


def _betacf(a, b, x):
    c, d = 1.0, 1 - (a + b) * x / (a + 1)
    d = 1 / (d if abs(d) > 1e-300 else 1e-300)
    h = d
    for m in range(1, 300):
        for num in (m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)),
                    -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))):
            d = 1 + num * d
            d = 1 / (d if abs(d) > 1e-300 else 1e-300)
            c = 1 + num / (c if abs(c) > 1e-300 else 1e-300)
            h *= d * c
        if abs(d * c - 1) < 1e-13:
            break
    return h


def betainc(a, b, x):
    if x <= 0 or x >= 1:
        return 0.0 if x <= 0 else 1.0
    front = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x))
    return front * _betacf(a, b, x) / a if x < (a + 1) / (a + b + 2) else 1 - front * _betacf(b, a, 1 - x) / b


def t_two_sided(t: float, df: float) -> float:
    return betainc(df / 2, 0.5, df / (df + t * t))


def t_quantile(p: float, df: float) -> float:
    lo, hi = 0.0, 1000.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if 1 - t_two_sided(mid, df) / 2 < p:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def welch(a: list[float], b: list[float], alpha: float = 0.05) -> dict | None:
    """Difference in means (b - a), Welch CI, p value and Hedges' g."""
    if len(a) < 2 or len(b) < 2:
        return None
    va, vb, na, nb = variance(a), variance(b), len(a), len(b)
    diff, se2 = fmean(b) - fmean(a), va / na + vb / nb
    if se2 == 0:
        return {"diff": diff, "ci": [diff, diff], "p": 1.0 if diff == 0 else 0.0, "g": 0.0}
    se = math.sqrt(se2)
    df = se2 ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1))
    crit = t_quantile(1 - alpha / 2, df)
    pooled = math.sqrt(((na - 1) * va + (nb - 1) * vb) / (na + nb - 2))
    g = diff / pooled * (1 - 3 / (4 * (na + nb) - 9)) if pooled else 0.0
    return {"diff": diff, "ci": [diff - crit * se, diff + crit * se], "p": t_two_sided(diff / se, df), "g": g}


def sample_size_two_proportions(p1: float, p2: float, alpha: float = 0.05, power: float = 0.8) -> int | None:
    """Participants needed per arm to detect p1 vs p2."""
    if abs(p1 - p2) < 1e-9:
        return None
    za, zb = Z.inv_cdf(1 - alpha / 2), Z.inv_cdf(power)
    bar = (p1 + p2) / 2
    n = (za * math.sqrt(2 * bar * (1 - bar)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2
    return math.ceil(n)


def minimum_detectable_lift(n: int, p1: float, alpha: float = 0.05, power: float = 0.8) -> float | None:
    """Smallest improvement over p1 that n participants per arm could reliably detect."""
    for step in range(1, 100):
        p2 = p1 + step / 100
        if p2 > 1:
            return None
        needed = sample_size_two_proportions(p1, p2, alpha, power)
        if needed and needed <= n:
            return step / 100
    return None


def holm(ps: list[float]) -> list[float]:
    order, out, running = sorted(range(len(ps)), key=lambda i: ps[i]), [0.0] * len(ps), 0.0
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (len(ps) - rank) * ps[i]))
        out[i] = running
    return out


METRICS = {
    "completion": {"label": "Task completion", "kind": "rate", "better": "up"},
    "time_s": {"label": "Time on task (completed only)", "kind": "mean", "better": "down", "unit": "s"},
    "wasted_clicks": {"label": "Clicks with no effect", "kind": "mean", "better": "down"},
    "nav_errors": {"label": "Navigation errors", "kind": "mean", "better": "down"},
    "validation_errors": {"label": "Form errors", "kind": "mean", "better": "down"},
    "help_requests": {"label": "Help requests", "kind": "mean", "better": "down"},
    "ease": {"label": "Self-reported ease (1-7)", "kind": "mean", "better": "up"},
}


def _arm_summary(metric: str, rows: list[dict], alpha: float) -> dict:
    if METRICS[metric]["kind"] == "rate":
        k, n = sum(r[metric] for r in rows), len(rows)
        return {"n": n, "k": k, "value": k / n if n else None, "ci": list(wilson(k, n, alpha)) if n else None}
    xs = values(metric, rows)
    if len(xs) < 2:
        return {"n": len(xs), "value": xs[0] if xs else None, "ci": None}
    half = t_quantile(1 - alpha / 2, len(xs) - 1) * math.sqrt(variance(xs) / len(xs))
    return {"n": len(xs), "value": fmean(xs), "ci": [fmean(xs) - half, fmean(xs) + half]}


def values(metric: str, rows: list[dict]) -> list[float]:
    # Abandoned sessions have no meaningful completion time.
    rows = [r for r in rows if r.get(metric) is not None and (metric != "time_s" or r["completion"])]
    return [float(r[metric]) for r in rows]


def analyse(arms: list[dict], rows: dict[str, list[dict]], primary: str, target: int, alpha: float = 0.05) -> dict:
    """Fixed-horizon analysis. arms[0] is the control. No test is run before every arm reaches its target."""
    control = arms[0]["key"]
    counts = {a["key"]: len(rows.get(a["key"], [])) for a in arms}
    ready = all(c >= target for c in counts.values())
    summaries = {a["key"]: {m: _arm_summary(m, rows.get(a["key"], []), alpha) for m in METRICS} for a in arms}
    comparisons = []
    for arm in arms[1:]:
        for m, spec in METRICS.items():
            a, b = rows.get(control, []), rows.get(arm["key"], [])
            res = None
            if spec["kind"] == "rate" and a and b:
                k1, k2 = sum(r[m] for r in a), sum(r[m] for r in b)
                lo, hi = newcombe(k1, len(a), k2, len(b), alpha)
                res = {"diff": k2 / len(b) - k1 / len(a), "ci": [lo, hi], "p": fisher_exact(k1, len(a), k2, len(b)),
                       "effect": cohens_h(k1 / len(a), k2 / len(b)), "effect_name": "Cohen's h", "test": "Fisher exact"}
            elif spec["kind"] == "mean":
                w = welch(values(m, a), values(m, b), alpha)
                if w:
                    res = {"diff": w["diff"], "ci": w["ci"], "p": w["p"], "effect": w["g"], "effect_name": "Hedges' g", "test": "Welch t"}
            if res:
                if not ready:  # do not show a p value someone could stop on
                    res["p"] = None
                comparisons.append({"arm": arm["key"], "metric": m, "primary": m == primary, **res})
    primaries = [c for c in comparisons if c["primary"]]
    if ready:
        for c, adj in zip(primaries, holm([c["p"] for c in primaries])):
            c["p_adjusted"] = adj
    decision = _decide(arms, primaries, counts, target, primary, alpha, ready)
    base = summaries[control].get(primary, {}).get("value")
    planning = None
    if primary == "completion" and base is not None:
        planning = {"baseline": base, "detectable_lift": minimum_detectable_lift(target, base, alpha),
                    "n_for_20pt": sample_size_two_proportions(base, base + 0.2, alpha) if base <= 0.8 else None}
    return {"ready": ready, "counts": counts, "target": target, "alpha": alpha, "primary": primary,
            "metrics": METRICS, "summaries": summaries, "comparisons": comparisons, "decision": decision, "planning": planning}


def _decide(arms, primaries, counts, target, primary, alpha, ready):
    if not ready:
        short = {k: max(0, target - v) for k, v in counts.items()}
        return {"verdict": "insufficient", "winner": None,
                "text": "Not enough participants yet. Still needed: " + ", ".join(f"{v} in {k}" for k, v in short.items() if v) + "."}
    better = METRICS[primary]["better"]
    wins = [c for c in primaries if c["p_adjusted"] < alpha and (c["diff"] > 0) == (better == "up")]
    losses = [c for c in primaries if c["p_adjusted"] < alpha and (c["diff"] > 0) != (better == "up")]
    label = {a["key"]: a["label"] for a in arms}
    if wins:
        best = max(wins, key=lambda c: abs(c["diff"]))
        return {"verdict": "improved", "winner": best["arm"],
                "text": f"{label[best['arm']]} improved {METRICS[primary]['label'].lower()} (adjusted p = {best['p_adjusted']:.3f})."}
    if losses and len(losses) == len(primaries):
        return {"verdict": "worse", "winner": None, "text": "The change made the primary metric worse. Keep the original."}
    return {"verdict": "inconclusive", "winner": None,
            "text": f"No difference in {METRICS[primary]['label'].lower()} can be claimed. The interval still includes zero."}
