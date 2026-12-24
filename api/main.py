"""Nexora private server. Parsed uploads live only for the current invocation."""

from pathlib import Path
from typing import Annotated, TypedDict
from threading import BoundedSemaphore
import math
import re
import time
import numpy as np
import pandas as pd
from pydantic import BaseModel, Field, StringConstraints, model_validator
from langgraph.graph import StateGraph, START, END
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from . import gateway

Name = Annotated[str, StringConstraints(min_length=1, max_length=300)]


class Passage(BaseModel):
    file: Name
    loc: Name
    text: str = Field(min_length=1, max_length=600)


class Sheet(BaseModel):
    file: Name
    headers: list[Name] = Field(min_length=1, max_length=80)
    rows: list[list[str]] = Field(min_length=1, max_length=10000)

    @model_validator(mode="after")
    def validate_table(self):
        n = len(self.headers)
        if (
            n * len(self.rows) > 200000
            or len(set(self.headers)) != n
            or any(len(r) != n for r in self.rows)
        ):
            raise ValueError("Invalid table dimensions")
        return self


class AnalysisRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1800)
    tables: list[Sheet] = Field(default_factory=list, max_length=5)
    quotes: list[Passage] = Field(default_factory=list, max_length=5)
    cloud: bool = False
    prior: str = Field(default="", max_length=320)


class State(TypedDict, total=False):
    request: AnalysisRequest
    statistics: list
    experiment: str
    checks: list
    warnings: list
    provider: str
    summary: str
    gateway_log: list
    evidence: list
    context: str
    trace: list


def regression(query, frame):
    from sklearn.linear_model import LinearRegression
    from sklearn.metrics import mean_absolute_error

    match = re.search(r"regression\s*:\s*(.+?)\s+from\s+([^?.!]+)", query, re.I)
    if not match:
        raise ValueError(
            "Specify regression: Target from Feature using two numeric column names."
        )
    names = {c.casefold(): c for c in frame}
    target, feature = [names.get(x.strip().casefold()) for x in match.groups()]
    if not feature or not target or target == feature:
        raise ValueError("Choose two distinct numeric columns in the first sheet.")
    rows = frame[[feature, target]].dropna()
    k = int(0.8 * len(rows))
    if (
        len(rows) < 30
        or rows[feature].nunique() < 3
        or rows[target].nunique() < 3
        or rows[feature].equals(rows[target])
    ):
        raise ValueError(
            "Regression requires 30 complete rows, varying columns and no identical target copy."
        )
    train, test = rows.iloc[:k], rows.iloc[k:]
    if train[feature].nunique() < 2:
        raise ValueError("Training feature has no variation.")
    model = LinearRegression().fit(train[[feature]], train[target])
    mae = mean_absolute_error(test[target], model.predict(test[[feature]]))
    baseline = mean_absolute_error(
        test[target], np.full(len(test), train[target].median())
    )
    return (
        f"Linear regression of {target} on {feature}, file order, {k} training rows and {len(test)} held out. "
        f"Mean absolute error {mae:.4g} vs training-median baseline {baseline:.4g}. "
        "Check feature availability and leakage before using these exploratory results."
    )


def data(s):
    statistics, checks, warnings = [], [], []
    experiment = ""
    for i, t in enumerate(s["request"].tables):
        frame = pd.DataFrame(t.rows, columns=t.headers)
        numeric = {}
        for k in t.headers:
            raw = (
                frame[k]
                .str.strip()
                .replace(r"(?i)^(?:n/?a|null|nan|-)?$", np.nan, regex=True)
            )
            if not raw.notna().any():
                continue
            clean = raw.astype("string").str.replace(r"^[$€£₹]\s*|%$", "", regex=True)
            numeric_pattern = (
                r"[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
            )
            clean = clean.where(clean.str.fullmatch(numeric_pattern))
            col = pd.to_numeric(
                clean.str.replace(",", "", regex=False), errors="coerce"
            ).astype(float)
            if (col.abs() > 1e100).any():
                raise ValueError("Numeric range exceeded")
            if col.count() and col.count() >= 0.8 * raw.count():
                numeric[k] = col
                vals = col.dropna()
                total = math.fsum(vals)
                if not math.isclose(vals.sum(), total, rel_tol=1e-9, abs_tol=1e-8):
                    raise ValueError("Unstable total")
                statistics.append(
                    dict(
                        file=t.file,
                        column=k,
                        total=total,
                        mean=float(vals.mean()),
                        count=len(vals),
                        minimum=float(vals.min()),
                        maximum=float(vals.max()),
                    )
                )
        checks.append(f"Python validated {len(numeric)} numeric column(s) in {t.file}.")
        if i == 0 and "regression" in s["request"].query.lower():
            try:
                experiment = regression(s["request"].query, pd.DataFrame(numeric))
            except ValueError as e:
                warnings.append(str(e))
    return dict(
        statistics=statistics, checks=checks, experiment=experiment, warnings=warnings
    )


def memory(s):
    return {"context": s["request"].prior}


def research(s):
    return {
        "evidence": [
            {"id": i + 1, **p.model_dump()} for i, p in enumerate(s["request"].quotes)
        ]
    }


def draft(s):
    payload = dict(
        query=s["request"].query,
        quotes=s.get("evidence", []),
        statistics=s.get("statistics", [])[:25],
    )
    return gateway.generate(payload)


def verify(s):
    warnings = s.get("warnings", []).copy()
    if s["request"].cloud and not s.get("summary"):
        warnings.append("No valid model draft was available. Showing local findings.")
    return dict(
        warnings=warnings,
        summary=s.get("summary", ""),
        provider=s.get("provider", "Python + local analysis"),
    )


def route(s):
    if s["request"].cloud and (s.get("evidence") or s.get("statistics")):
        return "draft"
    return "verify"


def logged(name, fn):
    def step(s: State):
        start = time.monotonic()
        result = fn(s)
        event = dict(
            role="Server · " + name,
            detail="Completed",
            ms=round(1000 * (time.monotonic() - start)),
        )
        result["trace"] = s.get("trace", []) + result.get("gateway_log", []) + [event]
        return result

    return step


builder = StateGraph(State)
for name, fn in [
    ("memory", memory),
    ("research", research),
    ("data", data),
    ("draft", draft),
    ("verify", verify),
]:
    builder.add_node(name, logged(name, fn))
builder.add_edge(START, "memory")
builder.add_conditional_edges(
    "memory", lambda s: "data" if s["request"].tables else "research"
)
builder.add_edge("data", "research")
builder.add_conditional_edges("research", route)
builder.add_edge("draft", "verify")
builder.add_edge("verify", END)
graph = builder.compile()
app = FastAPI(title="Nexora AI", version="1.0.0")
slots = BoundedSemaphore(3)


@app.middleware("http")
async def limit(request: Request, call_next):
    if request.method == "POST":
        length = request.headers.get("content-length", "")
        if not length.isdigit() or len(length) > 9 or int(length) > 16000000:
            return JSONResponse({"detail": "Invalid request size"}, status_code=413)
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            return JSONResponse({"detail": "Expected JSON"}, status_code=415)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
def health():
    return dict(status="ok", providers=[p[0] for p in gateway.providers()])


@app.post("/api/analyze")
def analyze(req: AnalysisRequest):
    if not slots.acquire(False):
        raise HTTPException(429, "Server busy")
    try:
        result = graph.invoke(
            {"request": req, "checks": [], "warnings": [], "trace": []},
            config={"recursion_limit": 10},
        )
        return {
            key: result.get(key, "")
            for key in [
                "summary",
                "experiment",
                "checks",
                "warnings",
                "trace",
                "provider",
                "statistics",
            ]
        }
    except (ValueError, ArithmeticError):
        raise HTTPException(422, "Unable to validate numerical data")
    finally:
        slots.release()


web = Path(__file__).resolve().parents[1] / "web"
if web.is_dir():
    app.mount("/", StaticFiles(directory=web, html=True), name="ui")
