/**
 * ============================================================
 * ChartRenderer — Renders charts based on backend recommendation
 * ============================================================
 * Supports: Bar, Line, Pie, Table, Scatter, Histogram, Heatmap
 * Uses Recharts library. Highlights anomalous data points.
 * Parent passes a unique `key` to force remount on new queries.
 * ============================================================
 */

import React, { useId, useMemo, useState, useSyncExternalStore } from 'react'
const CountryMap=React.lazy(()=>import('./CountryMap'))
import DenseScatter from './DenseScatter'
import { endTickMargin } from '../utils/helpers'
import {
    BarChart, Bar, ComposedChart, Area, Line, PieChart, Pie, Cell, Label, LabelList,
    ScatterChart, Scatter, ZAxis,
    XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    ReferenceDot,
} from 'recharts'
import '../styles/plot.css'

// Keep the native colour picker, SVG marks and legend in sync on theme changes.
const night = ['#b5aaff', '#58decb', '#ffb68e', '#82caff', '#f798cb', '#cbdf87']
const day = ['#6550e7', '#088579', '#c46138', '#2870bc', '#b74580', '#627b29']
const lightTheme = () => document.documentElement.dataset.theme === 'light'
function subscribeTheme(update) {
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
}

// Rounding is for crowded axis ticks only. Preserve the supplied values on hover.
const compactNumber = new Intl.NumberFormat(undefined, { notation: 'compact', maximumSignificantDigits: 4 })
const exactNumber = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 17 })
function numberTick(value) {
    if (!Number.isFinite(value)) return String(value)
    if (Math.abs(value) >= 10000) return compactNumber.format(value)
    if (value && Math.abs(value) < .001) return value.toExponential(2)
    return Number(value.toPrecision(5)).toString()
}
const readable = value => typeof value === 'number' ? exactNumber.format(value) : String(value ?? '—')
const ticks = { axisLine:false, tickLine:false, tickMargin:9,
    tick:{ fill:'var(--color-text-secondary)', fontSize:11.5, fontWeight:500 } }
const grid = { stroke:'var(--report-rule)', strokeDasharray:'3 4' }
const guide = { stroke:'var(--plot-tone)', strokeDasharray:'4 4', strokeOpacity:.7 }

function PlotTip({ active, label, payload, colors, total }) {
    // The shaded area mirrors the line and must not produce a duplicate readout.
    const items = payload?.filter(item => item.type !== 'none')
    if (!active || !items?.length) return null
    return <div className="plot-readout" role="status">
        {label != null && <strong>{String(label)}</strong>}
        {items.map((entry, i) => <div key={i}>
            <span className="plot-key" style={{ backgroundColor:colors[entry.dataKey] || entry.payload?.fill || entry.color || 'var(--plot-tone)' }} />
            <span>{entry.name}</span>
            <b>{readable(total > 0 ? entry.payload?.amount ?? entry.value : entry.value)}{total > 0 && ' · ' + (100 * entry.value / total).toFixed(2) + '%'}</b>
        </div>)}
    </div>
}

// IDs must be unique even when the same result is pinned, in chat and in Query.
function PlotFills({ prefix, colors, horizontal = false, area = false }) {
    return <defs>{colors.map((color, index) =>
        <linearGradient key={index} id={prefix + index} x1={horizontal ? '100%' : '0%'} y1="0%"
            x2="0%" y2={horizontal ? '0%' : '100%'}>
            <stop stopColor={color} stopOpacity={area ? .29 : 1} offset="0%" />
            <stop stopColor={color} stopOpacity={area ? .02 : .53} offset="100%" />
        </linearGradient>
    )}</defs>
}

function PlotLegend({ series, colors, displayLabel, hasAnomaly }) {
    return <div className="plot-legend">
        {series.map(key => <span key={key}>
            <i className="plot-key" style={{backgroundColor:colors[key]}} />
            {displayLabel || key}
        </span>)}
        {hasAnomaly && <span><i className="plot-key" style={{backgroundColor:'#db4563'}}/>Anomaly</span>}
    </div>
}

// ── Histogram: bucket values into bins ─────────────────────
function buildHistogramBins(data, column, binCount = 15) {
    const values = data.filter(row => row[column] != null).map(row => Number(row[column])).filter(Number.isFinite)
    if (values.length === 0) return []
    const min = Math.min(...values)
    const max = Math.max(...values)
    if (min === max) return [{ range: String(min), count: values.length }]
    const count = Math.min(binCount, Math.ceil(Math.sqrt(values.length)))
    const binWidth = (max - min) / count
    const digits = Math.min(15, Math.max(0, 1 - Math.floor(Math.log10(binWidth))))
    const formatEdge = value => Number(value.toFixed(digits)).toString()
    const bins = Array.from({ length: count }, (_, i) => {
        const left = formatEdge(min + i * binWidth)
        const right = formatEdge(i === count - 1 ? max : min + (i + 1) * binWidth)
        return { range: `[${left}, ${right}${i === count - 1 ? ']' : ')'}`, count: 0 }
    })
    values.forEach((v) => {
        const idx = Math.min(Math.floor((v - min) / binWidth), count - 1)
        bins[idx].count++
    })
    return bins
}

// Use the same contrast-tested stops for cells and their legend.
const heatStops = [[0,112,106], [63,64,104], [102,64,193]]
const heatLegend = 'linear-gradient(to right,' + heatStops.map(rgb=>'rgb('+rgb+')').join(',') + ')'
function heatColor(value, min, max) {
    const ratio = max === min ? .5 : Math.max(0, Math.min(1, (value - min) / (max - min)))
    const start = ratio < .5 ? 0 : 1
    const t = ratio * 2 - start
    const rgb = heatStops[start].map((c,i)=>Math.round(c + (heatStops[start+1][i] - c) * t))
    return 'rgb('+rgb+')'
}

// ── Shared chart title helper ───────────────────────────────
const glyphs = {
    table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
    bar: 'M4 20V10h3v10zM11 20V4h3v16zM18 20v-7h3v7z',
    line: 'M2 18l7-8 5 4 8-10M16 4h6v6',
    donut: 'M12 3a9 9 0 1 0 9 9h-5a4 4 0 1 1-4-4zM16 3.8a9 9 0 0 1 4.2 4.2H16z',
    scatter: 'M5 16h1m2-7h1m2 4h1m3-7h1m1 11h1m1-7h1',
    histogram: 'M2 20h20M4 20V9h4v11M8 9V4h4v16m0-13h4v13m0-7h4v7',
    heatmap: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
}
function ChartTitle({ icon, label, reason }) {
    return (
        <div className="plot-title">
            <h4>{icon && <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor"
                strokeWidth={icon==='scatter'?3:1.8} strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[icon]}/></svg>}{label}</h4>
            {reason && <p>{reason}</p>}
        </div>
    )
}

function ChartRenderer(props) {
    const {data,visualization:v}=props
    const [kind,setKind]=useState('')
    const [color,setColor]=useState('')
    const palette=useSyncExternalStore(subscribeTheme,lightTheme)?day:night
    const root=React.useRef(null)
    const rows=v?.plot_data||data||[]
    const switchable=['line','bar','pie'].includes(v?.chart_type)&&rows.length>=2&&rows.length<=120
    const pie=switchable&&v.allow_pie!==false&&rows.length<=6&&(!v.series||v.series.length<=1)&&rows.every(r=>Number.isFinite(r[v.y_axis])&&r[v.y_axis]>=0)&&rows.some(r=>r[v.y_axis]>0)
    const chosen=switchable && (kind!=='pie'||pie) ? kind : ''
    const current=chosen&&chosen!==v.chart_type?{...v,chart_type:chosen,reason:'Custom view · same underlying values'}:v
    const tone=palette[({scatter:1,histogram:2})[current?.chart_type] ?? 0]
    const customizable=['line','bar','pie','histogram','scatter','bullet','box'].includes(v?.chart_type)
    return <section ref={root} className="chart-shell studio-plot" data-chart={current?.chart_type}
        style={{'--plot-tone':tone,'--plot-accent':color||tone}}>
        <Plot {...props} visualization={current} accent={color||tone} palette={palette}/>
        {v&&v.chart_type!=='metric'&&<div className="plot-actions no-print">
            {switchable&&<select aria-label="Change chart" value={chosen} onChange={e=>setKind(e.target.value)}>
                <option value="">Original</option><option value="bar">Bar</option><option value="line">Line</option>
                {pie&&<option value="pie">Donut</option>}</select>}
            {customizable&&<input type="color" aria-label="Chart colour" title="Chart colour" value={color||tone} onChange={e=>setColor(e.target.value)}/>}
            {customizable&&color&&<button type="button" onClick={()=>setColor('')} aria-label="Restore chart colour" title="Restore chart colour">
                <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1.5 7"/>
                </svg>
            </button>}
            {document.fullscreenEnabled&&<button className="plot-expand" type="button"
                onClick={()=>document.fullscreenElement===root.current?document.exitFullscreen():root.current.requestFullscreen()}>
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>
                </svg>
                <span>Fullscreen</span>
            </button>}
        </div>}
    </section>
}

function Plot({ data, visualization, anomalies, compact = false, accent, palette }) {
    const fillId = 'plot-' + useId().replace(/[^a-z0-9_-]/gi, '') + '-'
    const COLORS=[accent,...palette.filter(c=>c!==accent)]
    const [distribution, setDistribution] = useState('')
    const chartData = useMemo(() => {
        if (visualization?.plot_data) return visualization.plot_data
        const axis = visualization?.x_axis
        if (!data || visualization?.chart_type !== 'line' || !axis) return data
        if (!visualization.axis_order) return data
        const positions = new Map(visualization.axis_order.map((value, index) => [value, index]))
        return [...data].sort((a, b) => positions.get(a[axis]) - positions.get(b[axis]))
    }, [data, visualization])

    const anomalyIndices = useMemo(() => {
        if (visualization?.plot_data || !anomalies?.anomaly_indices || !visualization?.y_axis) return new Set()
        return new Set(anomalies.anomaly_indices[visualization.y_axis] || [])
    }, [anomalies, visualization])

    const anomalyDots = useMemo(() => {
        if (!visualization?.x_axis || !visualization?.y_axis || anomalyIndices.size === 0) return []
        return data
            .filter((_, i) => anomalyIndices.has(i))
            .map((item, i) => ({
                key: `a-${i}`,
                x: item[visualization.x_axis],
                y: Number(item[visualization.y_axis]) || 0,
            }))
    }, [data, anomalyIndices, visualization])

    if (!chartData || (chartData.length === 0 && !visualization?.bins?.length)) {
        return <p style={{ color: 'var(--color-text-muted)' }}>No data to visualize.</p>
    }

    const { chart_type, x_axis, y_axis, reason } = visualization

    const measures = visualization.series?.length ? visualization.series : [y_axis]
    const colors = Object.fromEntries(measures.map((key,i) => [key,COLORS[i % COLORS.length]]))
    const displayLabel = measures.length === 1 ? visualization.display_label : undefined
    const height = compact ? 210 : 330
    const label = value => {
        const text = String(value ?? '')
        // Keep real hours visible on dense timelines without clipping a timestamp mid-minute.
        if (chart_type === 'line' && /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(text)) {
            return text.slice(5,10) + ' ' + text.slice(11,16)
        }
        const limit = compact ? 10 : 16
        return text.length > limit ? text.slice(0,limit-1) + '…' : text
    }
    const legend = <PlotLegend series={measures} colors={colors} displayLabel={displayLabel} hasAnomaly={anomalyDots.length > 0} />
    const anomaliesAt = horizontal => anomalyDots.map((d) => <ReferenceDot key={d.key}
        x={horizontal ? d.y : d.x} y={horizontal ? d.x : d.y} r={6} fill="#db4563" stroke="var(--report-base)" strokeWidth={2} />)

    if(chart_type==='map')return <React.Suspense fallback={<p>Drawing map…</p>}><CountryMap rows={chartData} x={x_axis} y={y_axis}/></React.Suspense>
    if(chart_type==='bullet'){
        const [actual,target]=measures
        const max=Math.max(...chartData.flatMap(row=>[row[actual],row[target]])) || 1
        return <div className="chart-container"><ChartTitle label={actual+' vs '+target} reason={reason}/>
            {chartData.map((r,i)=><div key={i} className="target-row">
                <div><span>{r[x_axis]}</span><b>{readable(r[actual])} / {readable(r[target])}</b></div>
                <div className="target-track" style={{position:'relative'}}>
                    <div style={{width:100*r[actual]/max+'%'}}/>
                    <span style={{left:100*r[target]/max+'%'}}/>
                </div></div>)}</div>
    }
    if(chart_type==='box'){
        const [lo,q1,median,q3,hi]=visualization.stats
        const pos=v=>hi===lo?50:5+90*(v-lo)/(hi-lo)
        return <div className="chart-container"><ChartTitle label={x_axis+' · Box plot'} reason={reason}/>
            <svg viewBox="0 0 100 27" width="100%" role="img" aria-label={'Median '+median}>
                <path stroke="currentColor" strokeWidth=".4" d={'M'+pos(lo)+' 13H'+pos(hi)}/>
                <rect x={pos(q1)} width={pos(q3)-pos(q1)} y="5" height="16" fill={accent} fillOpacity=".32" stroke={accent} strokeWidth=".4" rx="1"/>
                {[lo,median,hi].map((v,i)=><path key={i} stroke="currentColor" strokeWidth=".7" d={'M'+pos(v)+' 5v16'}/>)}
            </svg><p>Whiskers {lo} to {hi} · Q1 {q1} · Median {median} · Q3 {q3} · {visualization.outside} outside</p></div>
    }
    if (chart_type === 'metric') {
        return <dl className="result-metrics">{measures.map(key => <div key={key}>
            <dt>{key}</dt><dd>{String(chartData[0][key] ?? '—')}</dd>
        </div>)}</dl>
    }

    // ── Data Table ─────────────────────────────────────────
    if (chart_type === 'table' || !x_axis) {
        const cols = Object.keys(chartData[0] || {})
        const numeric = visualization.row_count === chartData.length && chartData.length > 1
            ? cols.filter(key => chartData.some(row => typeof row[key] === 'number')
                && chartData.every(row => row[key] == null || typeof row[key] === 'number'))
            : []
        return (
            <div className="chart-container">
                <ChartTitle icon="table" label="Data Table" reason={reason} />
                {numeric.length > 0 && <label className="distribution-choice">Explore a distribution
                    <select className="input-field" value={distribution} onChange={e => setDistribution(e.target.value)}>
                        <option value="">Choose a numeric column</option>
                        {numeric.map(key => <option key={key} value={key}>{key}</option>)}
                    </select>
                </label>}
                {numeric.includes(distribution) && <ChartRenderer data={chartData} visualization={{chart_type: 'histogram', x_axis: distribution}} compact={compact} />}
                <div className="data-table-container">
                    <table className="data-table">
                        <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                        <tbody>
                            {chartData.map((row, i) => (
                                <tr key={i} style={anomalyIndices.has(i) ? { background: 'rgba(231,76,60,0.15)' } : {}}>
                                    {cols.map((c) => <td key={c}>{String(row[c] ?? '—')}</td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        )
    }

    // Axis ticks may be shortened. The tooltip and legend always use the original names.
    if (chart_type === 'bar' || chart_type === 'histogram') {
        const histogram = chart_type === 'histogram'
        const horizontal = !histogram && chartData.length <= 10 && chartData.some(r => String(r[x_axis]).length >= 5)
        const rows = !histogram ? chartData : visualization.bins?.map(({ lower, upper, count }, index, all) => ({
            range: '[' + Number(lower.toPrecision(6)) + ', ' + Number(upper.toPrecision(6)) + (index === all.length - 1 ? ']' : ')'),
            count,
        })) ?? buildHistogramBins(chartData, x_axis, 15)
        const series = histogram ? ['count'] : measures
        const fills = histogram ? { count:accent } : colors
        const names = histogram ? 'Count' : displayLabel
        const category = histogram ? 'range' : x_axis
        const directLabels = !compact && !histogram && series.length === 1 && rows.length <= 8 &&
            rows.every(row => row[y_axis] >= 0 && readable(row[y_axis]).length <= 6)
        return (
            <div className="chart-container" data-horizontal={horizontal}
                data-signed={rows.some(row=>series.some(key=>row[key] < 0))}>
                <ChartTitle icon={chart_type} label={histogram ? 'Histogram — ' + x_axis : 'Bar Chart'} reason={reason} />
                <ResponsiveContainer width="100%" height={height}>
                    <BarChart data={rows} layout={horizontal?'vertical':'horizontal'} margin={{top:directLabels && !horizontal ? 22 : 8,right:directLabels && horizontal ? 58 : 14,left:0,bottom:4}}
                        barCategoryGap={histogram ? '3%' : '18%'} barGap={3}>
                        <PlotFills prefix={fillId} horizontal={horizontal} colors={series.map(key=>fills[key])} />
                        <CartesianGrid {...grid} vertical={horizontal} horizontal={!horizontal} />
                        {horizontal ? <XAxis {...ticks} type="number" tickFormatter={numberTick} minTickGap={12} />
                            : <XAxis {...ticks} dataKey={category} tickFormatter={histogram ? undefined : label} minTickGap={12} interval="preserveStartEnd" />}
                        {horizontal ? <YAxis {...ticks} type="category" width={compact?76:110} dataKey={category} tickFormatter={label} />
                            : <YAxis {...ticks} width={compact ? 46 : 58} tickFormatter={numberTick} allowDecimals={!histogram} />}
                        <Tooltip isAnimationActive={false} content={<PlotTip colors={fills}/>} cursor={{fill:accent,fillOpacity:.075,radius:7}} />
                        {series.map((measure, index) => <Bar key={measure} isAnimationActive={false} name={names || measure} dataKey={measure}
                            fill={'url(#' + fillId + index + ')'} activeBar={{stroke:fills[measure],strokeWidth:1.4}}
                            maxBarSize={histogram ? undefined : compact ? 36 : 56}
                            radius={horizontal ? [0,6,6,0] : histogram ? [3,3,0,0] : [7,7,0,0]}>
                            {directLabels && <LabelList dataKey={measure} formatter={readable} position={horizontal ? 'right' : 'top'}
                                offset={8} fill="var(--color-text-primary)" fontSize={12} fontWeight={600} />}
                        </Bar>)}
                        {!histogram && anomaliesAt(horizontal)}
                    </BarChart>
                </ResponsiveContainer>
                {histogram ? <PlotLegend series={series} colors={fills} displayLabel={names} /> : legend}
            </div>
        )
    }

    if (chart_type === 'line') {
        const shading = measures.length === 1
        const endMargin = endTickMargin(label(chartData.at(-1)?.[x_axis]))
        return (
            <div className="chart-container">
                <ChartTitle icon="line" label="Line Chart" reason={reason} />
                <ResponsiveContainer width="100%" height={height}>
                    <ComposedChart data={chartData} margin={{top:12,right:endMargin,left:0,bottom:6}}>
                        {shading && <PlotFills prefix={fillId} colors={[accent]} area />}
                        <CartesianGrid {...grid} vertical={false} />
                        <XAxis {...ticks} dataKey={x_axis} tickFormatter={label} minTickGap={12} interval="preserveStartEnd" padding={{left:6,right:6}} />
                        <YAxis {...ticks} width={compact ? 46 : 58} tickFormatter={numberTick} />
                        <Tooltip isAnimationActive={false} content={<PlotTip colors={colors} />} cursor={guide} />
                        {shading && <Area type="linear" dataKey={measures[0]} stroke="none" fill={'url(#' + fillId + '0)'}
                            fillOpacity={1} isAnimationActive={false} activeDot={false} legendType="none" tooltipType="none" />}
                        {measures.map(measure => <Line key={measure} name={displayLabel || measure} type="linear" dataKey={measure}
                            stroke={colors[measure]} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round"
                            dot={chartData.length <= (compact ? 24 : 48) ? {r:3.4,strokeWidth:2,fill:'var(--report-base)'} : false}
                            activeDot={{r:5.5,stroke:'var(--report-base)',strokeWidth:2.3}} isAnimationActive={false} />)}
                        {anomaliesAt(false)}
                    </ComposedChart>
                </ResponsiveContainer>
                {legend}
            </div>
        )
    }

    if (chart_type === 'pie') {
        // Percentage queries include both the original measure and its share.
        // Use the original units in the center, legend and hover readout.
        const original = y_axis?.match(/^(.+) \(% of total\)$/)?.[1]
        const amountKey = original && chartData.every(row=>Number.isFinite(row[original])) ? original : y_axis
        const pieData = chartData.map((item, i) => ({
            name: String(item[x_axis]),
            value: Number(item[y_axis]) || 0,
            amount: item[amountKey],
            fill: COLORS[i % COLORS.length],
        }))
        const total = pieData.reduce((sum, item) => sum + item.value, 0)
        const amountTotal = pieData.reduce((sum, item) => sum + Number(item.amount), 0)
        return (
            <div className="chart-container">
                <ChartTitle icon="donut" label="Donut chart" reason={reason} />
                <div className="plot-ring">
                    <ResponsiveContainer width="100%" height={compact ? 200 : 264}>
                        <PieChart>
                            <Pie data={pieData} isAnimationActive={false} dataKey="value" nameKey="name" cx="50%" cy="50%"
                                innerRadius="62%" outerRadius="91%" stroke="var(--report-base)" strokeWidth={2} startAngle={90} endAngle={-270}>
                                {pieData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                                <Label position="center" value={compactNumber.format(amountTotal)} fill="var(--color-text-primary)"
                                    style={{fontSize:compact ? 17 : 20,fontWeight:650}} />
                            </Pie>
                            <Tooltip isAnimationActive={false} content={<PlotTip colors={{}} total={total} />} />
                        </PieChart>
                    </ResponsiveContainer>
                    <div className="plot-share">
                        <strong>{displayLabel || amountKey}</strong>
                        {pieData.map((item,i)=><div key={i}>
                            <i className="plot-key" style={{backgroundColor:item.fill}} />
                            <span>{item.name}<small>{readable(item.amount)}</small></span>
                            <b>{total ? (100 * item.value / total).toFixed(2) + '%' : '—'}</b>
                        </div>)}
                    </div>
                </div>
            </div>
        )
    }

    if (chart_type === 'scatter') {
        const scatterData = !visualization.points && chartData
            .filter(item => item[x_axis] != null && item[y_axis] != null)
            .map(item => ({x:Number(item[x_axis]),y:Number(item[y_axis])}))
            .filter(item => Number.isFinite(item.x) && Number.isFinite(item.y))
        return (
            <div className="chart-container">
                <ChartTitle icon="scatter" label="Scatter Plot" reason={reason} />
                {visualization.points ? <DenseScatter points={visualization.points} xLabel={x_axis} yLabel={y_axis} height={height} accent={accent} /> :
                    <ResponsiveContainer width="100%" height={height}>
                        <ScatterChart margin={{ top:10, right:16, bottom:20, left:8 }}>
                            <CartesianGrid {...grid} />
                            <XAxis {...ticks} type="number" domain={['auto','auto']} dataKey="x" name={x_axis} tickFormatter={numberTick}
                                label={{value:label(x_axis),position:'insideBottom',offset:-13,fill:'var(--color-text-secondary)',fontSize:12}} />
                            <YAxis {...ticks} type="number" dataKey="y" name={y_axis} tickFormatter={numberTick}
                                label={{value:label(y_axis),angle:-90,position:'insideLeft',fill:'var(--color-text-secondary)',fontSize:12}} />
                            <ZAxis range={[48,48]} />
                            <Tooltip isAnimationActive={false} content={<PlotTip colors={{x:accent,y:accent}}/>} cursor={guide} />
                            <Scatter data={scatterData} isAnimationActive={false} fill={accent} fillOpacity={.7} stroke={accent} />
                        </ScatterChart>
                    </ResponsiveContainer>}
            </div>
        )
    }

    // ── Heatmap ────────────────────────────────────────────
    if (chart_type === 'heatmap') {
        const colNames = Object.keys(chartData[0] || {}).filter((k) => k !== x_axis)
        const rowLabels = chartData.map((row) => String(row[x_axis] ?? ''))
        // Correlation coefficients use one fixed scale across every result.
        const minVal = visualization.extent?.[0] ?? -1
        const maxVal = visualization.extent?.[1] ?? 1

        return (
            <div className="chart-container">
                <ChartTitle icon="heatmap" label="Heatmap" reason={reason} />
                {colNames.length>(compact?3:10) && <small>Scroll horizontally to see all {colNames.length} columns.</small>}
                <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Heatmap values">
                    <table className="plot-heatmap" style={{ borderCollapse: 'separate', borderSpacing: 4, fontSize: '0.8rem', margin: '0 auto' }}>
                        <thead>
                            <tr>
                                <th style={{ padding: '4px 8px' }}></th>
                                {colNames.map((c) => (
                                    <th key={c} style={{ padding: '4px 8px', color: 'var(--color-text-secondary)', textAlign: 'center', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>{c}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {chartData.map((row, ri) => (
                                <tr key={ri}>
                                    <td style={{ position:'sticky',left:0,zIndex:1,background:'var(--color-bg-card)',padding: '4px 8px', color: 'var(--color-text-secondary)', fontWeight: 600, whiteSpace: 'nowrap' }}>{rowLabels[ri]}</td>
                                    {colNames.map((c) => {
                                        const val = row[c] == null ? NaN : Number(row[c])
                                        return (
                                            <td key={c}
                                                title={`${rowLabels[ri]} × ${c} = ${isNaN(val) ? '—' : val.toFixed(4)}`}
                                                style={{
                                                    padding: compact?'8px':'8px 14px', borderRadius: 6, textAlign: 'center', whiteSpace:'nowrap',
                                                    background: isNaN(val) ? 'var(--report-header)' : heatColor(val, minVal, maxVal),
                                                    color: isNaN(val) ? 'var(--color-text-secondary)' : '#fff', fontWeight: 600, minWidth: 55,
                                                    cursor: 'default',
                                                }}>
                                                {isNaN(val) ? '—' : visualization.extent ? val.toLocaleString(undefined,{maximumSignificantDigits:8}) : val.toFixed(3)}
                                            </td>
                                        )
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, justifyContent: 'center', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        <span>Low ({readable(minVal)})</span>
                        <div style={{ width: 140, height: 12, borderRadius: 6, background: heatLegend }} />
                        <span>High ({readable(maxVal)})</span>
                    </div>
                </div>
            </div>
        )
    }

    return <p style={{ color: 'var(--color-text-muted)' }}>Unsupported chart type: {chart_type}</p>
}

export default ChartRenderer
