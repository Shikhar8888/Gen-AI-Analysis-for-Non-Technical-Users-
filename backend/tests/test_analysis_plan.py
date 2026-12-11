import json

import httpx
import pandas as pd
import pytest
from google import genai

from services.analysis_plan import AnalysisPlan, request_plan, run_plan
from services.viz_selector import select_visualization


def test_structured_provider_plan_and_result():
    response_plan = {
        "operation": "sum", "columns": ["Revenue"], "group_by": ["Date"], "date_grain": "month",
        "filters": [{"column": "Region", "comparison": "eq", "value": "East"}],
        "chart": "line", "explanation": "Monthly revenue for the East region.",
    }
    def respond(request):
        body = json.loads(request.content)
        assert body["generationConfig"]["responseMimeType"] == "application/json"
        assert "Revenue" in str(body["contents"])
        return httpx.Response(200, json={"candidates": [{"content": {"role": "model",
            "parts": [{"text": json.dumps(response_plan)}]}, "finishReason": "STOP"}]})
    with genai.Client(api_key="test-key", http_options={"client_args": {"transport": httpx.MockTransport(respond)}}) as client:
        plan, model = request_plan(client, "gemini-flash-latest", "East monthly sales", [{"name":"Revenue"}], None)
    assert model == "gemini-flash-latest"
    df = pd.DataFrame({"Region": ["East","West","East","East"], "Revenue": [4,99,5,7],
                       "Date":["2026-02-01","2026-02-02","2026-01-01","2026-01-03"]})
    result = run_plan(df, plan)
    assert result["data"] == [{"Date":"2026-01","Revenue":12},{"Date":"2026-02","Revenue":4}]
    chart = select_visualization(result["data"],result["columns"],2,recommendation=plan.chart)
    assert (chart["chart_type"], chart["x_axis"], chart["y_axis"]) == ("line","Date","Revenue")


def test_unknown_measure_is_rejected():
    with pytest.raises(ValueError, match="unknown dataset column"):
        run_plan(pd.DataFrame({"sales":[1]}), AnalysisPlan(operation="sum",columns=["cost"],explanation="Total cost"))


@pytest.mark.parametrize("rows,question,hint,kind", [
    ([{"city":"A","sales":3},{"city":"B","sales":7}], "rank cities", None, "bar"),
    ([{"city":"A","sales":3},{"city":"B","sales":7}], "share of sales", "pie", "pie"),
    ([{"city":"A","sales":-3},{"city":"B","sales":7}], "share of sales", "pie", "bar"),
    ([{"cost":1,"sales":7},{"cost":4,"sales":9}], "relationship", "scatter", "scatter"),
    ([{"total":12}], "total sales", "pie", "metric"),
])
def test_chart_uses_real_result_shape(rows,question,hint,kind):
    assert select_visualization(rows,list(rows[0]),len(rows),question=question,recommendation=hint)["chart_type"] == kind

@pytest.mark.parametrize("status", [404, 503])
def test_model_discovery_after_unavailable_alias(status):
    calls = []
    def respond(request):
        path = request.url.path
        calls.append(path)
        if "gemini-flash-latest:generateContent" in path:
            return httpx.Response(status, json={"error":{"code":status,"status":"NOT_FOUND" if status == 404 else "UNAVAILABLE","message":"Model unavailable"}})
        if request.method == "GET":
            return httpx.Response(200, json={"models":[{"name":"models/gemini-2.5-flash","supportedGenerationMethods":["generateContent"]}]})
        assert "gemini-2.5-flash:generateContent" in path
        return httpx.Response(200, json={"candidates":[{"content":{"role":"model","parts":[{"text":'{"operation":"count","explanation":"Count all rows."}'}]}}]})
    with genai.Client(api_key="test-key", http_options={"client_args":{"transport":httpx.MockTransport(respond)}}) as client:
        plan, model = request_plan(client,"gemini-flash-latest","Count rows",[],None)
    assert model=="gemini-2.5-flash" and plan.operation=="count"
    assert len(calls)==(4 if status == 503 else 3)
