import random

import pytest

from joycam import stats
from joycam.service import arm_sequence


def test_matches_scipy():
    sp = pytest.importorskip("scipy.stats", exc_type=ImportError)
    rng = random.Random(4)
    for _ in range(40):
        n1, n2 = rng.randint(3, 40), rng.randint(3, 40)
        k1, k2 = rng.randint(0, n1), rng.randint(0, n2)
        assert stats.fisher_exact(k1, n1, k2, n2) == pytest.approx(sp.fisher_exact([[k1, n1 - k1], [k2, n2 - k2]])[1], abs=1e-9)
        ci = sp.binomtest(k1, n1).proportion_ci(method="wilson")
        assert stats.wilson(k1, n1) == pytest.approx((ci.low, ci.high), abs=1e-9)
        a, b = [rng.gauss(10, 3) for _ in range(n1)], [rng.gauss(11, 5) for _ in range(n2)]
        ref, got = sp.ttest_ind(b, a, equal_var=False), stats.welch(a, b)
        rci = ref.confidence_interval()
        assert got["p"] == pytest.approx(ref.pvalue, abs=1e-8)
        assert got["ci"] == pytest.approx([rci.low, rci.high], abs=1e-5)


def test_known_values():
    assert stats.fisher_exact(1, 10, 9, 10) == pytest.approx(0.0010942, abs=1e-6)
    assert stats.wilson(8, 10) == pytest.approx((0.4901625, 0.9433178), abs=1e-6)
    assert stats.t_two_sided(2.228139, 10) == pytest.approx(0.05, abs=1e-6)
    assert stats.sample_size_two_proportions(0.5, 0.7) == 93
    assert stats.holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])


ARMS = [{"key": "control", "label": "Original"}, {"key": "variant_a", "label": "Change"}]


def rows(k, n):
    return [{"completion": int(i < k), "time_s": 40 + i, "wasted_clicks": 1, "nav_errors": 0, "validation_errors": 0, "help_requests": 0, "ease": 4} for i in range(n)]


def test_no_winner_and_no_p_value_before_target():
    r = stats.analyse(ARMS, {"control": rows(0, 9), "variant_a": rows(9, 9)}, "completion", 10)
    assert r["decision"]["verdict"] == "insufficient" and r["decision"]["winner"] is None
    assert all(c["p"] is None for c in r["comparisons"])


def test_verdicts():
    go = lambda a, b: stats.analyse(ARMS, {"control": rows(a, 20), "variant_a": rows(b, 20)}, "completion", 20)["decision"]
    assert go(6, 17)["verdict"] == "improved" and go(6, 17)["winner"] == "variant_a"
    assert go(10, 11)["verdict"] == "inconclusive"
    assert go(18, 5)["verdict"] == "worse"


def test_time_ignores_abandoned_sessions():
    r = stats.analyse(ARMS, {"control": rows(3, 10), "variant_a": rows(10, 10)}, "completion", 10)
    assert r["summaries"]["control"]["time_s"]["n"] == 3


def test_randomisation_is_balanced_and_repeatable():
    seq = arm_sequence("seed", 3, 60)
    assert [seq.count(i) for i in range(3)] == [20, 20, 20]
    assert seq == arm_sequence("seed", 3, 60) and seq != arm_sequence("other", 3, 60)
