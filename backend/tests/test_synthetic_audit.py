"""Reproducible numerical and graphical audits. No model or database used here."""
from collections import Counter, defaultdict
from statistics import mean, median

import pandas as pd
import pytest

from services.analysis_plan import AnalysisPlan, run_plan, apply_explicit_rank_order
from services.insight_generator import generate_insights
from services.viz_selector import select_visualization
from services.overview import overview, Options
from services.anomaly_detector import detect_anomalies
from tests.synthetic_cases import ledger, cases, totals


def plot(frame, spec, question=""):
    plan = AnalysisPlan(**dict({"explanation":"Test"}, **spec))
    plan = apply_explicit_rank_order(plan,question)
    result=run_plan(frame,plan,include_frame=True)
    viz=select_visualization(result["data"],result["columns"],result["row_count"],question=question,
            dimensions=plan.group_by,operation=plan.operation,percent_of_total=plan.percent_of_total,
            full_frame=result.get("full_frame"), recommendation=plan.chart)
    return result, viz


@pytest.fixture(scope='module')
def large():
    rows=ledger()
    return rows, pd.DataFrame(rows)


@pytest.mark.parametrize("i",range(15))
def test_ledger(large,i):
    rows,frame=large
    c=cases(rows)[i]
    answer,chart=plot(frame,c["plan"],c["question"])
    name=c["name"]
    assert chart["chart_type"]==c["chart"], name
    data=chart.get("plot_data") or answer["data"]
    x,y=chart["x_axis"],chart["y_axis"]
    expected=c["expected"]
    if name=="empty":
        assert not data
    elif name=="heat":
        groups=Counter()
        for row in rows:
            groups[row["Region"],row["Hour"]]+=row["Revenue"]
        assert answer["row_count"]==expected
        assert all(row["Hour = "+str(i)]==groups[row["Region"],i] for row in data for i in range(24))
    elif name=="median":
        assert data==[{"Score":expected}]
    elif name=="scatter":
        assert len(chart["points"])==expected
        assert Counter(map(tuple, chart["points"]))==Counter((r["Units"],r["Cost"]) for r in rows)
    elif name=="corr":
        assert data[0]["Cost"]==pytest.approx(1)
    elif name=="histogram":
        bins=chart["bins"]
        assert sum(b["count"] for b in bins)==expected
        for b in bins:
            assert b["count"]==sum(r["Score"] is not None and b["lower"]<=r["Score"] and
                                    (r["Score"]<b["upper"] or b==bins[-1] and r["Score"]==b["upper"]) for r in rows)
    elif name=="outliers":
        assert chart["outside"]==expected
        assert chart["stats"][2]==median(r["Score"] for r in rows if r["Score"] is not None)
    else:
        assert len(data)==len(expected)
        assert {r[x]:r[y] for r in data}==pytest.approx(dict(expected))
        if name=="target":
            assert {r[x]:r["Target"] for r in data}==dict(totals(rows,'Region','Target'))
        if name=="bottom":
            assert [r[x] for r in data]==list(expected)
        if name in ("monthly","daily"):
            assert (chart.get("axis_order") or [r[x] for r in data])==sorted(expected)


@pytest.mark.parametrize("seed",range(20))
@pytest.mark.parametrize("op",["mean","sum","median","max","min","count","nunique"])
def test_randomized_against_standard_library(seed,op):
    rows=ledger(601+seed*13,seed)
    rows.extend(rows[:7])
    col="Score" if seed%2 else "Profit"
    grouped=defaultdict(list)
    for r in rows:
        if r["Region"]!="South" and r["Units"]>5 and r[col] is not None:
            grouped[r["Product"]].append(r[col])
    fn={"sum":sum,"mean":mean,"median":median,"min":min,"max":max,"count":len,
        "nunique":lambda v:len(set(v))}[op]
    expected={k:fn(v) for k,v in grouped.items()}
    result,viz=plot(pd.DataFrame(rows),dict(operation=op,columns=[col],group_by=["Product"],
        filters=[dict(column="Region",comparison="ne",value="south"),dict(column="Units",comparison="gt",value="5")]))
    assert viz["chart_type"]=="bar"
    assert {r[viz["x_axis"]]:r[viz["y_axis"]] for r in result["data"]}==pytest.approx(expected)
    assert result["audit"]["matched"]==sum(r["Region"]!="South" and r["Units"]>5 for r in rows)
    assert result["audit"]["missing"][col]==sum(r["Region"]!="South" and r["Units"]>5 and r[col] is None for r in rows)


def test_bottom_without_explicit_sort():
    frame=pd.DataFrame({"Region":["A","B","C"],"Revenue":[30,20,10]})
    result,_=plot(frame,dict(operation="sum",group_by=["Region"],columns=["Revenue"],limit=2),
                  "Bottom 2 regions by total revenue")
    assert [r["Revenue"] for r in result["data"]]==[10,20]


def test_tied_categories_do_not_name_a_single_winner():
    result=overview(pd.DataFrame({"Region":["A","B","C"],"Revenue":[9,9,1]}),Options())
    assert any("tie" in n.lower() and "A" in n and "B" in n for n in result["notes"])


def test_partial_share_is_not_a_pie():
    frame=pd.DataFrame({"City":["A","B","C"],"Revenue":[70,20,10]})
    answer,viz=plot(frame,dict(operation="sum",columns=["Revenue"],group_by=["City"],percent_of_total=True,
                               limit=2, sort_by="Revenue",descending=True))
    assert viz["chart_type"]=="bar"
    assert sum(r[viz["y_axis"]] for r in answer["data"])==90


def test_negative_denominator_is_not_a_positive_pie():
    frame=pd.DataFrame({"City":["A","B"],"Revenue":[-40,-60]})
    _,viz=plot(frame,dict(operation="sum",columns=["Revenue"],group_by=["City"],percent_of_total=True))
    assert viz["chart_type"]!="pie"


def test_zero_iqr_extreme_point():
    frame=pd.DataFrame({"Score":[0,0,0,0,0,0,11]})
    answer,viz=plot(frame,dict(operation="rows",columns=["Score"]),"Draw a boxplot")
    flagged=detect_anomalies(answer["data"],["Score"])
    assert flagged["anomaly_count"]==viz["outside"]==1


def test_constant_correlation_does_not_plot_diagonals_as_observations():
    result,viz=plot(pd.DataFrame({"X":[1,1,1],"Y":[3,5,7]}),dict(operation="correlation",columns=["X","Y"]))
    text=generate_insights(result["data"],result["columns"],operation="correlation")["summary"]
    assert "undefined" in text
    assert viz["chart_type"] in ["heatmap","table"]


def test_one_month_does_not_draw_a_trend():
    result,viz=plot(pd.DataFrame({"Date":["2024-01-18","2024-01-21"],"Sales":[1,2]}),
        dict(operation="sum",columns=["Sales"],group_by=["Date"],date_grain="month"))
    assert viz["chart_type"] in ["bar","metric"]


def test_missing_group_remains_visible():
    df=pd.DataFrame({"Region":["North","West",None],"Sales":[1,2,4]})
    result,viz=plot(df,dict(operation="sum",group_by=["Region"],columns=["Sales"]))
    assert viz["chart_type"]=="bar"
    assert sum(r["Sales"] for r in result["data"])==7
    assert any("Missing" in str(r["Region"]) for r in viz.get("plot_data",[]))


def test_days_out_of_order_serialize_in_calendar_order():
    rows=[dict(Month=m,Sales=s) for m,s in [("Feb",3),("Dec",1),("Jan",2)]]
    viz=select_visualization(rows,list(rows[0]),3,dimensions=["Month"])
    assert viz["axis_order"]==["Jan","Feb","Dec"]


@pytest.mark.parametrize("i,phrases", [
    (0, ["West","3,442,852"]), (1, ["2024-05","615,120"]), (2, ["West","25.94%"]),
    (3, ["lowest","Lamp","610,666"]), (4, ["Sofa","1,375,625"]), (5, ["Median","50"]),
    (6, ["Pearson","is 1."]), (7, ["10,909","15 bins"]), (8, ["25 and 75","11 observations"]),
    (9, ["12,000 complete pairs"]), (10, ["1 of 4"]), (11, ["Canada","1,550,753"]),
    (12, ["181,278","Hour","Region"]), (13, ["37,496","2024-05-17"]), (14, ["No rows matched"]),
])
def test_interpretation(large,i,phrases):
    rows,frame=large
    c=cases(rows)[i]
    result,viz=plot(frame,c["plan"],c["question"])
    data=viz["plot_data"] if c["name"]=="daily" else result["data"]
    text=generate_insights(data,result["columns"],row_count=result["row_count"],audit=result["audit"],chart=viz,
                           dimensions=c["plan"]["group_by"],operation=c["plan"]["operation"])["summary"]
    assert all(p in text for p in phrases), text


def test_numeric_filter_does_not_reorder_groups():
    plan=AnalysisPlan(operation="sum",columns=["Revenue"],group_by=["Region"],explanation="Test")
    assert apply_explicit_rank_order(plan,"By region for orders with at least 5 units")==plan


@pytest.mark.parametrize("question,followup", [
    ("What is the total Revenue for each Region?",False),
    ("Now do the same for Product equal to Chair only.",True),
    ("What percentage of total Revenue does each Region contribute?",False),
    ("Now show total Revenue by Region for all products",False),
    ("What about North?",True),
    ("Group by Product instead",True),
    ("By region?",True),
    ("Keep the filters and calculate average Revenue",True),
    ("Show a histogram of Score",False),
    ("Now only for West",True),
    ("How many rows?",False),
    ("What is the median of Score ignoring missing values?",False),
    ("Show it as a pie chart",True),
    ("वही सिर्फ North के लिए",True),
])
def test_context_scope(question,followup):
    from services.context_manager import needs_previous_result
    assert needs_previous_result(question,["Region","Revenue","Product","Score"]) is followup


def test_no_scalar_measure_for_unobserved_rows():
    frame=pd.DataFrame({"Region":["A","B"],"Sales":[1,2]})
    result,_=plot(frame,dict(operation="sum",columns=["Sales"],filters=[dict(column="Region",comparison="eq",value="Z")]))
    assert result["data"]==[{"Sales":None}]
    assert result["audit"]["matched"]==0
