import httpx
import pytest
from fastapi.testclient import TestClient
from api import gateway
from api.main import app

client = TestClient(app)
path = "/api/analyze"
quote = dict(
    file="travel.txt", loc="Paragraph 1", text="Travel claims are due within 7 days."
)
table = dict(
    file="amounts.csv",
    headers=["Month", "Amount"],
    rows=[["Jan", "₹1,200"], ["Feb", "300"], ["Mar", ""]],
)


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    for k in ["GROQ_API_KEY", "GROQ_MODEL", "OLLAMA_URL", "OLLAMA_MODEL"]:
        monkeypatch.delenv(k, raising=False)

    def forbidden(*a, **kw):
        pytest.fail("Unexpected external request")

    monkeypatch.setattr(gateway.httpx, "post", forbidden)


def test_health():
    assert client.get("/api/health").json() == {"status": "ok", "providers": []}


def test_numbers():
    r = client.post(path, json=dict(query="amount", tables=[table]))
    assert r.status_code == 200
    assert r.json()["statistics"][0]["total"] == 1500
    assert r.json()["statistics"][0]["mean"] == 750
    assert r.headers["cache-control"] == "no-store"


def test_empty_provider():
    r = client.post(path, json=dict(query="travel", quotes=[quote], cloud=True)).json()
    assert not r["summary"] and r["warnings"]


def test_permission(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setenv("GROQ_MODEL", "example")
    assert (
        client.post(path, json=dict(query="travel", quotes=[quote])).status_code == 200
    )


def test_invalid():
    for payload in [
        dict(query=""),
        dict(query="x", tables=[{**table, "rows": [["one"]]}]),
        dict(query="y", quotes=[quote] * 6),
    ]:
        assert client.post(path, json=payload).status_code == 422
    assert client.post(path, content="test").status_code == 415


def test_unavailable(monkeypatch):
    monkeypatch.setattr(gateway, "providers", lambda: [("Mock", "test", "fake", {})])

    def down(*a, **kw):
        raise httpx.ReadTimeout("private message")

    monkeypatch.setattr(gateway.httpx, "post", down)
    r = client.post(path, json=dict(query="travel", quotes=[quote], cloud=True))
    assert (
        r.json()["warnings"]
        and len([e for e in r.json()["trace"] if "Mock" in e["role"]]) == 2
    )
    assert "private message" not in r.text


def test_fallback(monkeypatch):
    monkeypatch.setattr(
        gateway,
        "providers",
        lambda: [("Groq", "primary", "fake", {}), ("Ollama", "fallback", "fake", {})],
    )
    calls = []

    def send(url, **kwargs):
        calls.append(url)
        req = httpx.Request("POST", "https://example.invalid/")
        if url == "primary":
            return httpx.Response(429, request=req)
        return httpx.Response(
            200,
            request=req,
            json={"choices": [{"message": {"content": "Submit within 7 days [1]."}}]},
        )

    monkeypatch.setattr(gateway.httpx, "post", send)
    r = client.post(path, json=dict(query="travel", quotes=[quote], cloud=True)).json()
    assert calls == ["primary", "primary", "fallback"]
    assert r["provider"] == "Ollama LLM"
    assert "7 days" in r["summary"]


@pytest.mark.parametrize(
    "text", ["Submit in 777 days [1].", "Claims [2]", "No references", ""]
)
def test_bad_draft(text):
    assert not gateway.grounded(text, dict(quotes=[quote], statistics=[]))


def test_regression():
    data = dict(
        file="data.csv",
        headers=["X", "Y"],
        rows=[[str(i), str(3 * i + 2)] for i in range(50)],
    )
    r = client.post(path, json=dict(query="regression: Y from X", tables=[data])).json()
    assert "10 held out" in r["experiment"]
    assert "baseline" in r["experiment"]


def test_declines_tiny_sample():
    r = client.post(
        path, json=dict(query="regression: Amount from Month", tables=[table])
    ).json()
    assert r["warnings"] and not r["experiment"]
