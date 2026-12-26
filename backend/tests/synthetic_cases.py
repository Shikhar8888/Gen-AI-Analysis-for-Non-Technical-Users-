"""Synthetic ledger with expected answers calculated independently using Python's standard library."""
import csv
import datetime as dt
import io
import random
from collections import Counter
from statistics import median

REGIONS = ("North", "South", "West", "East")
PRODUCTS = ("Lamp", "Chair", "Desk", "Sofa", "Rug")
COUNTRIES = ("India","France","Canada","Japan","Egypt","Brazil","Mexico","Australia","Spain")


def ledger(size=12000, seed=401):
    rng = random.Random(seed)
    result = []
    for i in range(size):
        date = dt.date(2023, 1, 1) + dt.timedelta(days=i % 731)
        region = REGIONS[rng.randrange(4)]
        product = PRODUCTS[rng.randrange(5)]
        units = rng.randint(1, 38)
        revenue = units * [13, 47, 82, 125, 21][PRODUCTS.index(product)] + REGIONS.index(region)
        result.append(dict(Date=str(date), Region=region, Product=product, Units=units, Revenue=revenue,
                           Target=units*58, Profit=revenue-170, Cost=units*3+17,
                           Country=rng.choice(COUNTRIES), Hour=rng.randrange(24),
                           Score=None if i%11==0 else 5000 if i%991==0 else rng.randrange(100)))
    rng.shuffle(result)
    return result


def as_csv(rows):
    output=io.StringIO(newline="")
    writer=csv.DictWriter(output,fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode()


def totals(rows,key,metric="Revenue"):
    sums=Counter()
    for row in rows:
        sums[row[key]]+=row[metric]
    return sums


def cases(rows):
    regions=totals(rows,"Region")
    north=[r for r in rows if r["Region"]=="North"]
    months=Counter()
    for r in rows:
        months[r["Date"][:7]]+=r["Revenue"]
    share={k:v*100/sum(regions.values()) for k,v in regions.items()}
    scores=[r["Score"] for r in rows if r["Score"] is not None]
    def item(name,question,chart,answer,operation="sum",columns=("Revenue",),group=(),**kwargs):
        plan=dict(operation=operation,columns=list(columns),group_by=list(group),explanation=question,**kwargs)
        return dict(name=name,question=question,chart=chart,expected=answer,plan=plan)
    return [
        item("regional","What is the total Revenue for each Region?","bar",regions,group=["Region"]),
        item("monthly","Show the sum of Revenue for each calendar month across all years, in chronological order.","line",dict(months),group=["Date"],date_grain="month"),
        item("share","What percentage of total Revenue does each Region contribute?","pie",share,group=["Region"],percent_of_total=True),
        item("bottom","Show the bottom 2 Products by total Revenue, lowest first.","bar",dict(sorted(totals(rows,'Product').items(),key=lambda p:p[1])[:2]),group=["Product"],limit=2,sort_by="Revenue"),
        item("filtered","What is total Revenue by Product for the North region only?","bar",totals(north,"Product"),group=["Product"],filters=[dict(column="Region",comparison="eq",value="North")]),
        item("median","What is the median of Score ignoring missing values?","metric",median(scores),"median",["Score"]),
        item("corr","What is the Pearson correlation coefficient between Units and Cost?","heatmap",1.0,"correlation",["Units","Cost"]),
        item("histogram","Show a histogram of all Score values.","histogram",len(scores),"rows",["Score"]),
        item("outliers","Draw a box plot of Score to check for outliers.","box",sum(v>100 for v in scores),"rows",["Score"]),
        item("scatter","Show a scatter plot of all individual Units and Cost pairs.","scatter",len(rows),"rows",["Units","Cost"]),
        item("target","Compare total Revenue and total Target by Region.","bullet",regions,columns=["Revenue","Target"],group=["Region"]),
        item("map","Map total Revenue by Country.","map",totals(rows,"Country"),group=["Country"]),
        item("heat","Show a heatmap of total Revenue by Region and Hour.","heatmap",96,group=["Region","Hour"]),
        item("daily","Sum Revenue by Date for each day, earliest first.","line",totals(rows,"Date"),group=["Date"],date_grain="day"),
        item("empty","Sum Revenue by Region for Product equal to Bicycle.","table",{},group=["Region"],filters=[dict(column="Product",comparison="eq",value="Bicycle")]),
    ]
