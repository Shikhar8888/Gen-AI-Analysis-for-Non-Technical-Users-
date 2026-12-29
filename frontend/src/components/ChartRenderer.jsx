/**
 * ============================================================
 * ChartRenderer — Renders charts based on backend recommendation
 * ============================================================
 * Supports: Bar, Line, Pie, Table, Scatter, Histogram, Heatmap
 * Uses Recharts library. Highlights anomalous data points.
 * Parent passes a unique `key` to force remount on new queries.
 * ============================================================
 */

import React, { useMemo, useState } from 'react'
const CountryMap=React.lazy(()=>import('./CountryMap'))
import DenseScatter from './DenseScatter'
import {useReducedMotion} from './TrackMotion'
import {
    BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
    ScatterChart, Scatter, ZAxis,
    XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    ReferenceDot,
} from 'recharts'

const palette = ['#739900', '#4782df', '#f18849', '#a368d2', '#159d92', '#da547a']
const tooltipStyle = { background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: 8, color: 'var(--color-text-primary)' }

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

// ── Heatmap: map a value to a blue→purple→red gradient ─────
function heatColor(value, min, max) {
    const ratio = max === min ? 0.5 : (value - min) / (max - min)
    if (ratio >= 0.5) {
        const t = (ratio - 0.5) * 2
        return `rgb(${Math.round(108 + 123 * t)},${Math.round(99 - 99 * t)},${Math.round(255 - 213 * t)})`
    }
    const t = ratio * 2
    return `rgb(${Math.round(52 + 56 * t)},${Math.round(152 - 53 * t)},${Math.round(219 + 36 * t)})`
}

// ── Shared chart title helper ───────────────────────────────
function ChartTitle({ icon, label, reason }) {
    return (
        <div style={{ marginBottom: '1rem' }}>
            <h4 style={{ color: 'var(--color-text-secondary)', margin: 0 }}>{icon} {label}</h4>
            {reason && <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '4px 0 0' }}>{reason}</p>}
        </div>
    )
}

function ChartRenderer(props) {
    const {data,visualization:v}=props
    const [kind,setKind]=useState('')
    const [color,setColor]=useState(palette[0])
    const root=React.useRef(null)
    const rows=v?.plot_data||data||[]
    const switchable=['line','bar','pie'].includes(v?.chart_type)&&rows.length>=2&&rows.length<=120
    const pie=switchable&&v.allow_pie!==false&&rows.length<=6&&(!v.series||v.series.length<=1)&&rows.every(r=>Number.isFinite(r[v.y_axis])&&r[v.y_axis]>=0)&&rows.some(r=>r[v.y_axis]>0)
    const chosen=switchable && (kind!=='pie'||pie) ? kind : ''
    const current=chosen&&chosen!==v.chart_type?{...v,chart_type:chosen,reason:'Custom view · same underlying values'}:v
    return <section ref={root} className="chart-shell">
        <Plot {...props} visualization={current} accent={color}/>
        {v&&v.chart_type!=='metric'&&<div className="plot-actions no-print">
            {switchable&&<select aria-label="Change chart" value={chosen} onChange={e=>setKind(e.target.value)}>
                <option value="">Original</option><option value="bar">Bar</option><option value="line">Line</option>
                {pie&&<option value="pie">Donut</option>}</select>}
            {(['line','bar','pie','histogram'].includes(v.chart_type)||v.chart_type==='scatter'&&!v.points)&&<input type="color" aria-label="Chart colour" value={color} onChange={e=>setColor(e.target.value)}/>}
            {document.fullscreenEnabled&&<button type="button" onClick={()=>document.fullscreenElement?document.exitFullscreen():root.current.requestFullscreen()}>Fullscreen</button>}
        </div>}
    </section>
}

function Plot({ data, visualization, anomalies, compact = false, accent }) {
    const animate = !useReducedMotion()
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

    if(chart_type==='map')return <React.Suspense fallback={<p>Drawing map…</p>}><CountryMap rows={chartData} x={x_axis} y={y_axis}/></React.Suspense>
    if(chart_type==='bullet'){
        const [actual,target]=measures
        const max=Math.max(1,...chartData.flatMap(row=>[row[actual],row[target]]))
        return <div className="chart-container"><ChartTitle label={actual+' vs '+target} reason={reason}/>
            {chartData.map((r,i)=><div key={i}>{r[x_axis]} · {r[actual]} / {r[target]}
                <div style={{background:'var(--color-border)',position:'relative',height:14,margin:'6px 0 14px'}}>
                    <div style={{background:accent,height:'100%',width:100*r[actual]/max+'%'}}/>
                    <span style={{position:'absolute',borderLeft:'3px solid currentColor',height:22,top:-4,left:100*r[target]/max+'%'}}/>
                </div></div>)}</div>
    }
    if(chart_type==='box'){
        const [lo,q1,median,q3,hi]=visualization.stats
        const pos=v=>hi===lo?50:5+90*(v-lo)/(hi-lo)
        return <div className="chart-container"><ChartTitle label={x_axis+' · Box plot'} reason={reason}/>
            <svg viewBox="0 0 100 27" width="100%" role="img" aria-label={'Median '+median}>
                <path stroke="currentColor" strokeWidth=".4" d={'M'+pos(lo)+' 13H'+pos(hi)}/>
                <rect x={pos(q1)} width={pos(q3)-pos(q1)} y="5" height="16" fill={accent}/>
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
                <ChartTitle icon="📋" label="Data Table" reason={reason} />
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

    // ── Bar Chart ──────────────────────────────────────────
    if (chart_type === 'bar') {
        const horizontal=chartData.length<=10 && chartData.some(r=>String(r[x_axis]).length>=5)
        return (
            <div className="chart-container">
                <ChartTitle icon="📊" label="Bar Chart" reason={reason} />
                <ResponsiveContainer width="100%" height={compact ? 205 : 350}>
                    <BarChart data={chartData} layout={horizontal?'vertical':'horizontal'}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                        {horizontal?<XAxis type="number" tick={{fill:'var(--color-text-muted)',fontSize:11}}/>:<XAxis dataKey={x_axis} tick={{fill:'var(--color-text-muted)',fontSize:11}}/>}
                        {horizontal?<YAxis type="category" width={compact?75:115} dataKey={x_axis} tickFormatter={v=>String(v).slice(0,compact?10:16)} tick={{fill:'var(--color-text-muted)',fontSize:11}}/>:<YAxis tick={{fill:'var(--color-text-muted)',fontSize:11}}/>}
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend />
                        {measures.map((measure, index) => <Bar key={measure} isAnimationActive={animate} animationDuration={400} name={visualization.display_label||measure} dataKey={measure} fill={COLORS[index % COLORS.length]} radius={[4, 4, 0, 0]} />)}
                        {!horizontal&&anomalyDots.map((d) => <ReferenceDot key={d.key} x={d.x} y={d.y} r={8} fill="#e74c3c" stroke="#fff" strokeWidth={2} />)}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        )
    }

    // ── Line Chart ─────────────────────────────────────────
    if (chart_type === 'line') {
        return (
            <div className="chart-container">
                <ChartTitle icon="📈" label="Line Chart" reason={reason} />
                <ResponsiveContainer width="100%" height={compact ? 205 : 350}>
                    <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                        <XAxis dataKey={x_axis} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} />
                        <YAxis tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend />
                        {measures.map((measure, index) => <Line key={measure} name={visualization.display_label||measure} type="linear" dataKey={measure} stroke={COLORS[index % COLORS.length]} strokeWidth={2.5} dot={chartData.length <= 80 ? { r: 3 } : false} isAnimationActive={animate && chartData.length <= 80} animationDuration={450} />)}
                        {anomalyDots.map((d) => <ReferenceDot key={d.key} x={d.x} y={d.y} r={8} fill="#e74c3c" stroke="#fff" strokeWidth={2} />)}
                    </LineChart>
                </ResponsiveContainer>
            </div>
        )
    }

    // ── Pie Chart ──────────────────────────────────────────
    if (chart_type === 'pie') {
        const pieData = chartData.map((item) => ({
            name: String(item[x_axis]),
            value: Number(item[y_axis]) || 0,
        }))
        return (
            <div className="chart-container">
                <ChartTitle icon="🥧" label="Donut chart" reason={reason} />
                <ResponsiveContainer width="100%" height={compact ? 205 : 350}>
                    <PieChart>
                        <Pie data={pieData} isAnimationActive={animate} animationDuration={400} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="42%" outerRadius="73%" label={compact ? false : entry => entry.name + ' ' + (entry.percent * 100).toFixed(1) + '%'}>
                            {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend />
                    </PieChart>
                </ResponsiveContainer>
            </div>
        )
    }

    // ── Scatter Chart ──────────────────────────────────────
    if (chart_type === 'scatter') {
        if (visualization.points) {
            return <div className="chart-container">
                <ChartTitle icon="🔵" label="Scatter Plot" reason={reason} />
                <DenseScatter points={visualization.points} xLabel={x_axis} yLabel={y_axis} height={compact ? 205 : 350} />
            </div>
        }
        const scatterData = chartData.filter(item => item[x_axis] != null && item[y_axis] != null).map((item) => ({
            x: Number(item[x_axis]) || 0,
            y: Number(item[y_axis]) || 0,
        }))
        return (
            <div className="chart-container">
                <ChartTitle icon="🔵" label="Scatter Plot" reason={reason} />
                <ResponsiveContainer width="100%" height={compact ? 205 : 350}>
                    <ScatterChart margin={{ bottom: 20, left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                        <XAxis type="number" domain={['auto', 'auto']} dataKey="x" name={x_axis} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
                            label={{ value: x_axis, position: 'insideBottom', offset: -10, fill: 'var(--color-text-muted)', fontSize: 12 }} />
                        <YAxis dataKey="y" name={y_axis} tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
                            label={{ value: y_axis, angle: -90, position: 'insideLeft', fill: 'var(--color-text-muted)', fontSize: 12 }} />
                        <ZAxis range={[40, 40]} />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: '3 3' }} />
                        <Scatter data={scatterData} isAnimationActive={animate} animationDuration={400} fill={accent} fillOpacity={0.75} />
                    </ScatterChart>
                </ResponsiveContainer>
            </div>
        )
    }

    // ── Histogram ──────────────────────────────────────────
    if (chart_type === 'histogram') {
        const bins = visualization.bins?.map(({ lower, upper, count }, index, all) => ({
            range: '[' + Number(lower.toPrecision(6)) + ', ' + Number(upper.toPrecision(6)) + (index === all.length - 1 ? ']' : ')'),
            count,
        })) ?? buildHistogramBins(chartData, x_axis, 15)
        return (
            <div className="chart-container">
                <ChartTitle icon="📉" label={`Histogram — ${x_axis}`} reason={reason} />
                <ResponsiveContainer width="100%" height={compact ? 205 : 350}>
                    <BarChart data={bins} barCategoryGap="2%">
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                        <XAxis dataKey="range" tick={{ fill: 'var(--color-text-muted)', fontSize: 10 }} interval="preserveStartEnd" />
                        <YAxis tick={{ fill: 'var(--color-text-muted)', fontSize: 12 }}
                            label={{ value: 'Count', angle: -90, position: 'insideLeft', fill: 'var(--color-text-muted)' }} />
                        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v, 'Count']} />
                        <Bar dataKey="count" isAnimationActive={animate} animationDuration={400} fill={accent} radius={[2, 2, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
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
                <ChartTitle icon="🌡️" label="Heatmap" reason={reason} />
                {colNames.length>(compact?3:10) && <small>Scroll horizontally to see all {colNames.length} columns.</small>}
                <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Heatmap values">
                    <table style={{ borderCollapse: 'separate', borderSpacing: 3, fontSize: '0.78rem', margin: '0 auto' }}>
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
                                                    background: isNaN(val) ? '#1a1a2e' : heatColor(val, minVal, maxVal),
                                                    color: '#fff', fontWeight: 600, minWidth: 55,
                                                    transition: 'transform 0.15s',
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
                        <span>Low ({minVal.toFixed(2)})</span>
                        <div style={{ width: 140, height: 12, borderRadius: 6, background: 'linear-gradient(to right, rgb(52,152,219), rgb(108,99,255), rgb(231,76,60))' }} />
                        <span>High ({maxVal.toFixed(2)})</span>
                    </div>
                </div>
            </div>
        )
    }

    return <p style={{ color: 'var(--color-text-muted)' }}>Unsupported chart type: {chart_type}</p>
}

export default ChartRenderer
