from conftest import Trace, smooth, struggling

from joycam.detection import detect


def kinds(trace):
    return [f["kind"] for f in detect(trace.numbered())]


def test_smooth_session_has_no_friction():
    assert kinds(smooth()) == []


def test_inactivity_alone_is_not_friction():
    assert kinds(Trace().page("shop").click("shop", "card", after=45000).page("product")) == []


def test_visual_signals_alone_are_not_friction():
    t = Trace().page("shop")
    for _ in range(5):
        t.add("visual", "shop", text="Looked away from the screen")
    assert kinds(t) == []


def test_visual_signals_annotate_without_changing_severity():
    t = struggling()
    plain = {f["signature"]: (f["severity"], f["confidence"]) for f in detect(t.numbered())}
    t.events.append({"t": t.events[5]["t"], "type": "visual", "page": "product", "component": "", "data": {"text": "Head turned left"}})
    withv = detect(t.numbered())
    assert any(f["visual"] for f in withv)
    assert {f["signature"]: (f["severity"], f["confidence"]) for f in withv} == plain


def test_struggle_is_detected_with_evidence():
    found = detect(struggling().numbered())
    assert {"no_response", "scroll_hunt", "abandon"} <= {f["kind"] for f in found}
    assert all(f["event_ids"] and f["interpretations"] and 0 < f["confidence"] < 1 for f in found)


def test_rage_click_needs_a_click_without_effect():
    working, broken = Trace().page("cart"), Trace().page("cart")
    for _ in range(4):
        working.click("cart", "qty-plus", after=200, effect=True)
        broken.click("cart", "qty-plus", after=200, effect=False)
    assert kinds(working) == []
    assert kinds(broken) == ["rage_click"]


def test_validation_loop_and_menu_hopping():
    t = Trace().page("checkout").add("validation", "checkout", field="phone", message="x").add("validation", "checkout", field="phone", message="x")
    assert kinds(t) == ["validation_loop"]
    t = Trace().page("shop").click("shop", "nav-a", role="nav").page("shop", key="shop:a").click("shop", "nav-b", role="nav", after=3000).page("shop", key="shop:b")
    assert "menu_hopping" in kinds(t)


def test_purposeful_menu_use_is_not_hopping():
    t = Trace().page("shop").click("shop", "nav-a", role="nav").page("shop", key="shop:a", after=50).click("shop", "card", after=3000).page("product", after=50)
    t.click("product", "nav-cart", role="nav", after=3000).page("cart", after=50)
    assert kinds(t) == []


def test_each_removal_explains_one_add():
    t = Trace().page("product")
    for _ in range(2):
        t.add("action", "product", "add-button", name="add_to_cart", key="a")
    t.add("action", "cart", "cart-item", name="remove_item", key="a")
    assert kinds(t) == ["undo"]
