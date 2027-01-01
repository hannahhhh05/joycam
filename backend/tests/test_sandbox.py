import pytest

from joycam import sandbox
from joycam.agent.codemods import LIBRARY


@pytest.mark.parametrize("opt", [o for opts in LIBRARY.values() for o in opts], ids=lambda o: o["id"])
def test_library_edits_apply_and_pass(opt):
    before = sandbox.read_component(opt["file"])
    after = sandbox.apply_edits(before, opt["edits"])
    assert [c for c in sandbox.static_checks(opt["file"], before, after) if not c["pass"]] == []


def test_cannot_read_outside_workspace():
    for name in ("../__init__.py", "/etc/passwd", "Other.jsx"):
        with pytest.raises(sandbox.SandboxError):
            sandbox.read_component(name)


@pytest.mark.parametrize("bad", ["fetch('/x')", "window.top.x", "localStorage.a", "eval('1')", "new Function('x')", "import('x')",
                                 "<img src='https://x.test/a.png' />", "a.constructor", "<script>1</script>", "document.cookie"])
def test_dangerous_source_is_refused(bad):
    before = sandbox.read_component("AddToCart.jsx")
    after = before.replace("        Add\n", "        {" + bad + "}\n")
    assert any(not c["pass"] for c in sandbox.static_checks("AddToCart.jsx", before, after))


def test_extra_imports_and_lost_controls_are_refused():
    before = sandbox.read_component("AddToCart.jsx")
    assert any(not c["pass"] for c in sandbox.static_checks("AddToCart.jsx", before, "import x from 'left-pad';\n" + before))
    assert any(not c["pass"] for c in sandbox.static_checks("AddToCart.jsx", before, before.replace('data-jc="add-button"', "")))


def test_edit_must_match_once():
    with pytest.raises(sandbox.SandboxError):
        sandbox.apply_edits("a a", [("a", "b")])
