"""Independent expected answers for calculation, narration, and chart regressions."""
import pandas as pd
import pytest

from services.analysis_plan import AnalysisPlan, run_plan
from services.insight_generator import generate_insights
from services.viz_selector import select_visualization


def calculate(rows, **fields):
    return run_plan(pd.DataFrame(rows), AnalysisPlan(explanation="Test calculation", **fields))


def test_shares_use_full_filtered_denominator_before_top_n():
    rows = [{"Store": name, "Amount": value, "Area": area} for name, value, area in [
        ("A", "$1,200.00", " North "), ("A", "($200.00)", "north"),
        ("B", "$500", "NORTH"), ("C", "$500", "North"), ("D", "$800", "South")]]
    answer = calculate(rows, operation="sum", columns=["Amount"], group_by=["Store"], percent_of_total=True,
                       filters=[{"column":"Area","comparison":"eq","value":"north"}], sort_by="Amount", descending=True, limit=1)
    assert answer["data"] == [{"Store":"A","Amount":1000,"Amount (% of total)":50}]


def test_independent_aggregations_handle_refunds_and_missing_values():
    rows = [{"Team":t,"Sales":v} for t,v in [("A",10),("A",20),("A",-6),("A",None),("B",100),("C",None)]]
    stats = [{"column":"Sales","statistic":op,"label":op} for op in ["sum","mean","median","count"]]
    answer = calculate(rows, operation="aggregate",group_by=["Team"],measures=stats)
    assert answer["data"] == [{"Team":"A","sum":24,"mean":8,"median":10,"count":3},
                              {"Team":"B","sum":100,"mean":100,"median":100,"count":1},
                              {"Team":"C","sum":None,"mean":None,"median":None,"count":0}]
    assert calculate(rows,operation="mean",columns=["Sales"])["data"] == [{"Sales":31}]


@pytest.mark.parametrize("values", [["$10","€5"], ["10,50","5,25"]])
def test_ambiguous_amounts_need_clarification(values):
    with pytest.raises(ValueError):
        calculate([{"amount":v} for v in values], operation="sum",columns=["amount"])


def test_month_order_and_multiple_measures_survive_chart_selection():
    rows=[{"Month":"Dec","Sales":50,"Costs":30},{"Month":"Feb","Sales":20,"Costs":12},{"Month":"Jan","Sales":60,"Costs":40}]
    viz=select_visualization(rows,list(rows[0]),3,dimensions=["Month"])
    assert viz["chart_type"]=="line" and viz["series"]==["Sales","Costs"]
    assert viz["axis_order"]==["Jan","Feb","Dec"]


def test_numeric_region_ids_are_dimensions():
    rows=[{"Region ID":105,"Sales":27},{"Region ID":401,"Sales":40}]
    result=select_visualization(rows,list(rows[0]),2,recommendation="scatter",dimensions=["Region ID"])
    assert (result["chart_type"],result["x_axis"],result["y_axis"])==("bar","Region ID","Sales")


def test_preview_does_not_claim_full_distribution_or_population_insights():
    rows=[{"Score":1},{"Score":2}]
    assert select_visualization(rows,["Score"],1000,recommendation="histogram")["chart_type"]=="table"
    insights=generate_insights(rows,["Score"],row_count=1000)
    assert "1,000" in insights["summary"] and insights["highlights"]==[]


def test_correlation_reads_off_diagonal_and_requires_computation():
    rows=[{"x":1,"y":3},{"x":2,"y":2},{"x":3,"y":1}]
    matrix=calculate(rows,operation="correlation",columns=["x","y"])
    insights=generate_insights(matrix["data"], matrix["columns"], operation="correlation")
    assert "-1" in insights["highlights"][0]
    ordinary=generate_insights(rows[:2],["x","y"])
    assert "correlation" not in str(ordinary).lower()


def test_zero_denominator_and_missing_measure_do_not_become_percentages_or_zero():
    rows=[{"Group":"A","Amount":1},{"Group":"B","Amount":-1}]
    with pytest.raises(ValueError,match="undefined"):
        calculate(rows,operation="sum",columns=["Amount"],group_by=["Group"],percent_of_total=True)
    assert calculate([{"Amount":None}],operation="sum",columns=["Amount"])["data"]==[{"Amount":None}]


def test_date_filter_includes_the_entire_requested_day():
    rows = [{"When": timestamp, "Net": amount} for timestamp, amount in [
        ("2026-02-02T03:00:00Z", 5), ("2026-02-02T21:00:00Z", 7), ("2026-02-03T00:00:00Z", 10)]]
    ans = calculate(rows, operation="sum", columns=["Net"],
                    filters=[{"column": "When", "comparison": "eq", "value": "2026-02-02"}])
    assert ans["data"] == [{"Net": 12}]


@pytest.mark.parametrize("operation,named", [("sum", False), ("sum", True), ("aggregate", True)])
def test_redundant_group_projection_preserves_ranking_and_share(operation, named):
    rows = [{"Region": region, "Revenue": value} for region, value in [("A", 12), ("B", 7), ("B", 11)]]
    measures = [{"column": "Revenue", "statistic": "sum", "label": "Total Revenue"}] if named else []
    result = calculate(rows, operation=operation, columns=["Region", "Revenue"], group_by=["Region"],
                       measures=measures, percent_of_total=True, sort_by="Revenue", descending=True)
    label = "Total Revenue" if named else "Revenue"
    assert result["data"] == [{"Region": "B", label: 18, label + " (% of total)": 60},
                              {"Region": "A", label: 12, label + " (% of total)": 40}]


def test_distinct_aggregations_cannot_be_silently_substituted():
    with pytest.raises(ValueError, match="conflict"):
        calculate([{"a": 1}], operation="mean", columns=["a"],
                  measures=[{"column": "a", "label": "total", "statistic": "sum"}])


def test_anomalies_respect_measure_selection_and_result_coverage():
    from services.anomaly_detector import detect_anomalies
    rows = [{"Group ID": x, "Revenue": x} for x in [1, 2, 3, 4, 5, 100]]
    assert set(detect_anomalies(rows, ["Revenue"])["anomaly_indices"]) == {"Revenue"}
    assert detect_anomalies(rows, ["Revenue"], row_count=5000)["anomaly_count"] == 0


def test_formatted_amounts_use_numeric_extrema_in_individual_and_mixed_statistics():
    rows = [{"Value": v} for v in ["$9", "$120.00", "($80)"]]
    assert calculate(rows, operation="max", columns=["Value"])["data"] == [{"Value": 120}]
    assert calculate(rows, operation="aggregate", measures=[
        {"statistic": "min", "column": "Value", "label": "Low"},
        {"statistic": "max", "column": "Value", "label": "High"}])["data"] == [{"Low": -80, "High": 120}]


def test_automatic_chart_survives_table_hint_and_honors_explicit_table():
    rows = [{"Region": "East", "Revenue": 16}, {"Region": "West", "Revenue": 4}]
    inputs = (rows, list(rows[0]), len(rows))
    assert select_visualization(*inputs, recommendation="table")["chart_type"] == "bar"
    assert select_visualization(*inputs, graph_type="table")["chart_type"] == "table"
    assert select_visualization(*inputs, question="show revenue by region as a table")["chart_type"] == "table"


def test_two_group_trend_preserves_missing_combinations_and_sorts_dates():
    rows = [{"Date": "2026-02", "Region": "East", "Revenue": 10},
            {"Date": "2026-01", "Region": "West", "Revenue": 3},
            {"Date": "2026-01", "Region": "East", "Revenue": 0}]
    result = select_visualization(rows, list(rows[0]), 3, dimensions=["Region", "Date"])
    assert result["chart_type"] == "line"
    assert result["plot_data"] == [
        {"Date": "2026-01", "Region = East": 0, "Region = West": 3},
        {"Date": "2026-02", "Region = East": 10, "Region = West": None}]


def test_metric_preserves_each_named_value_without_implying_comparable_units():
    rows = [{"Revenue": 0, "Orders": 5}]
    result = select_visualization(rows, list(rows[0]), 1, recommendation="table")
    assert result["chart_type"] == "metric" and result["series"] == ["Revenue", "Orders"]


@pytest.mark.parametrize("direction,first", [("highest first", "South"), ("lowest to highest", "North")])
def test_explicit_grouped_ranking_overrides_missing_or_inverted_plan_sort(direction, first):
    from services.analysis_plan import apply_explicit_rank_order
    plan = AnalysisPlan(operation="sum", group_by=["Region"], columns=["Revenue"], limit=1,
                        descending=first == "North", explanation="Regional revenue")
    corrected = apply_explicit_rank_order(plan, f"Rank regions by total Revenue, {direction}.")
    result = run_plan(pd.DataFrame({"Region": ["North", "South"], "Revenue": [100, 120]}), corrected)
    assert result["data"][0]["Region"] == first


def test_large_distribution_includes_values_after_preview_and_skips_missing():
    frame = pd.DataFrame({"value": [0] * 500 + [100] * 99 + [None]})
    plan = AnalysisPlan(operation="rows", columns=["value"], chart="histogram", explanation="Distribution")
    answer = run_plan(frame, plan, include_frame=True)
    chart = select_visualization(answer["data"], answer["columns"], answer["row_count"],
                                 full_frame=answer["full_frame"], operation="rows")
    assert chart["chart_type"] == "histogram"
    assert len(answer["data"]) == 500
    assert chart["bins"][0]["count"] == 500 and chart["bins"][-1]["count"] == 99
    assert sum(b["count"] for b in chart["bins"]) == 599


def test_daily_chart_beyond_preview_is_complete_and_chronological():
    frame = pd.DataFrame({"day": pd.date_range("2023-01-01", periods=731).strftime("%Y-%m-%d"),
                          "total": range(731)}).iloc[::-1]
    chart = select_visualization(frame.head(500).to_dict("records"), list(frame), len(frame),
                                 dimensions=["day"], operation="sum", full_frame=frame)
    assert chart["chart_type"] == "line"
    assert [row["total"] for row in chart["plot_data"]] == list(range(731))


def test_observation_request_uses_pairs_while_coefficient_uses_matrix():
    from services.analysis_plan import resolve_pair_intent
    matrix = AnalysisPlan(operation="correlation", columns=["x", "y"], explanation="Compare")
    pairs = resolve_pair_intent(matrix, "Show x and y as individual observations")
    assert pairs.operation == "rows"
    assert resolve_pair_intent(pairs, "Show the Pearson correlation of x and y").operation == "correlation"
    frame = pd.DataFrame({"x": list(range(600)), "y": [None] + [0] * 599})
    chart = select_visualization(frame.head(500).to_dict("records"), list(frame), len(frame),
                                 operation=pairs.operation, full_frame=frame)
    assert chart["chart_type"] == "scatter"
    assert len(chart["points"]) == 599 and chart["points"][-1] == [599, 0]


def test_automatic_time_series_and_shares_prioritize_question_over_conflicting_hints():
    rows = [{"Month": "Jan", "n": 3}, {"Month": "Feb", "n": 1}]
    assert select_visualization(rows, list(rows[0]), 2, question="Monthly totals", recommendation="bar")["chart_type"] == "line"
    assert select_visualization(rows, list(rows[0]), 2, question="Rank months by volume", recommendation="line")["chart_type"] == "bar"
    sales = [{"City": "A", "Revenue": 75}, {"City": "B", "Revenue": 25}]
    assert select_visualization(sales, list(sales[0]), 2, percent_of_total=True, recommendation="bar")["chart_type"] == "pie"


def test_retry_incomplete_aggregate_without_sending_source_rows():
    from types import SimpleNamespace
    from services.analysis_plan import request_plan

    requests = []
    def respond(**params):
        requests.append(params["contents"])
        text = ('{"operation":"aggregate","explanation":"Monthly totals"}' if len(requests) == 1 else
                '{"operation":"sum","columns":["a","b"],"group_by":["day"],"date_grain":"month","explanation":"Totals"}')
        return SimpleNamespace(text=text, model_version="test-model")

    client = SimpleNamespace(models=SimpleNamespace(generate_content=respond))
    plan, _ = request_plan(client, "test-model", "Monthly totals for a and b", ["a", "b", "day"], None)
    assert len(requests) == 2 and requests[0] == requests[1]
    assert plan.columns == ["a", "b"] and plan.operation == "sum"


def test_summary_names_the_highest_group_and_handles_ties():
    rows = [{"Region": 1, "Revenue": 18}, {"Region": 2, "Revenue": 12345}]
    summary = generate_insights(rows, list(rows[0]), dimensions=["Region"])["summary"]
    assert "12,345" in summary and "Region 2" in summary
    rows[0]["Revenue"] = 12345
    assert "highest" not in generate_insights(rows, list(rows[0]), dimensions=["Region"])["summary"]
