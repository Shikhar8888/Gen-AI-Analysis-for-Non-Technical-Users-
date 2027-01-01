import React, { useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getMyDatasets, getSchema } from '../api/datasets'
import { forecastQuery } from '../api/queries'
import { runWhatIf } from '../api/scenario'
import { endTickMargin } from '../utils/helpers'
import WorkspaceHeader from './WorkspaceHeader'
import '../styles/projections.css'

const operations = {increase_pct:'Increase by %', decrease_pct:'Decrease by %', multiply:'Multiply by', set_value:'Set each value to'}
const number = v => v == null ? '—' : v.toLocaleString('en-US',{maximumSignificantDigits:8})
const short = v => v.toLocaleString('en-US',{notation:'compact', maximumSignificantDigits:4})
const adjustment = column => ({column, operation:'increase_pct', value:'10'})

function detail(err) {
    const reason = err.response?.data?.detail
    return typeof reason === 'string' ? reason : reason?.[0]?.msg || 'Could not complete this request. Please try again.'
}

function PeriodTooltip({active, payload}) {
    const row = payload?.[0]?.payload
    if (!active || !row) return null
    // The forecast lines join the last actual. Don't count the join as a prediction.
    return <div className="period-popover">
        <b>{row.x}</b>
        {payload.map(({dataKey, name, value, stroke}) => {
            if (row.actual != null && dataKey === 'estimate') return null
            return <div key={dataKey} style={{'--trace':stroke}}>{name}<strong>{number(value)}</strong></div>
        })}
    </div>
}

function Projection({base, scenario, measure}) {
    const band = useId()
    // Keep the projection visible when the full series would squeeze the
    // forecast into a handful of pixels. The model still uses every period.
    const [recent, setRecent] = useState(() => base.historical.length > 60)
    const history = recent ? base.historical.slice(-12) : base.historical
    const last = history.at(-1)
    const rows = history.map(p=>({...p, actual:p.y}))
    // Anchor each path to the last observed period, never to the first future date.
    rows.at(-1).estimate = last.y
    if (scenario) rows.at(-1).scenario = scenario.historical.at(-1).y
    base.forecast.forEach((p,i)=>rows.push({...p, estimate:p.y, scenario:scenario?.forecast[i].y}))
    const labels = new Map(rows.map(p=>[p.position,p.x]))
    const ticks = rows.map(p=>p.position)
    const sameDate = rows[0].x.includes('T') && rows[0].x.slice(0,10) === rows.at(-1).x.slice(0,10)
    const tickLabel = position => {
        const value = labels.get(position) || ''
        if (sameDate) return value.slice(11,19)
        if (value.includes('T')) return value.slice(0,16).replace('T',' ')
        return value.length>10 && Number.isFinite(+value) ? short(+value) : value
    }
    const first = base.forecast[0]
    const endMargin = endTickMargin(tickLabel(rows.at(-1).position))
    const projected = scenario?'Baseline':'Projected'
    const dot = {r:3.5, fill:'var(--report-base)', strokeWidth:2}
    const activeDot = {r:5, stroke:'var(--report-base)', strokeWidth:2}
    return <div className="projection" data-comparison={Boolean(scenario)}>
        <div className="lab-stats">
            <div>Last observed<strong>{number(last.y)}</strong><small>{last.x}</small></div>
            <div>{scenario?'Baseline':'Next estimate'}<strong>{number(first.y)}</strong><small>{first.x}</small></div>
            {scenario ? <div>After changes<strong>{number(scenario.forecast[0].y)}</strong><small>{first.x}</small></div>
              : <div>Historical trend<strong>{base.trend}</strong><small>{base.method === 'linear'
                    ? base.r_squared == null ? 'Constant series' : 'Historical fit · R² ' + base.r_squared.toFixed(3)
                    : '3-value moving average'}</small></div>}
        </div>
        <div className="projection-heading">
            <div><h3>{measure}</h3>
                <small>{history.length} recorded · {base.forecast.length} projected {base.forecast.length===1?'period':'periods'}</small>
            </div>
            {base.historical.length>12 && <button type="button" aria-pressed={recent} onClick={()=>setRecent(!recent)}>
                {recent?'Show '+(base.observations > base.historical.length ? 'last ' : 'all ')+base.historical.length+' actuals':'Focus on last 12 actuals'}
            </button>}
        </div>
        <div className="lab-legend"><span>Actual</span><span>{projected}</span>{scenario && <span>Scenario</span>}</div>
        <div className="lab-chart">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rows} margin={{top:12,right:endMargin,left:0,bottom:6}} aria-label={measure+' forecast'}>
                    <defs>
                        <linearGradient id={band} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--projected)" stopOpacity=".12"/>
                            <stop offset="100%" stopColor="var(--projected)" stopOpacity=".02"/>
                        </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--report-rule)" vertical={false}/>
                    <XAxis dataKey="position" type="number" ticks={ticks} tickFormatter={tickLabel}
                        domain={['dataMin','dataMax']} minTickGap={24} interval="preserveStartEnd" tickMargin={10} tickLine={false}
                        axisLine={{stroke:'var(--report-rule)'}} stroke="var(--color-text-muted)"/>
                    <YAxis width="auto" tickMargin={10} tickFormatter={short} domain={['auto','auto']} axisLine={false} tickLine={false} stroke="var(--color-text-muted)"/>
                    <ReferenceArea x1={last.position} x2={rows.at(-1).position} fill={'url(#'+band+')'} fillOpacity={1} stroke="none"/>
                    <ReferenceLine x={last.position} stroke="var(--projected)" strokeOpacity=".55" strokeDasharray="3 5"/>
                    <Tooltip isAnimationActive={false} cursor={{stroke:'var(--color-text-muted)',strokeDasharray:'2 4'}} content={<PeriodTooltip/>}/>
                    <Line dataKey="actual" name="Actual" stroke="var(--observed)" strokeWidth={3} dot={history.length<32 && dot} activeDot={activeDot} isAnimationActive={false}/>
                    {scenario && <Line dataKey="scenario" name="Scenario" stroke="var(--adjusted)" strokeWidth={3} dot={dot} activeDot={activeDot} isAnimationActive={false}/>}
                    <Line dataKey="estimate" name={projected} stroke="var(--projected)" strokeWidth={2.6} strokeDasharray="6 5" dot={dot} activeDot={activeDot} isAnimationActive={false}/>
                </LineChart>
            </ResponsiveContainer>
        </div>
        <p>{base.summary} {base.observations} periods used. {base.combined > 0 && base.combined+' repeated rows combined by '+base.aggregation+'. '}
            {base.excluded > 0 && base.excluded+' incomplete rows excluded. '}
            {base.irregular && 'Uneven spacing. Future labels use a typical interval of '+base.step+'. '}
            {base.observations>history.length && 'Showing the most recent '+history.length+' actuals. '}
            Estimates are uncertain. Historical fit does not measure future accuracy.</p>
        <details><summary>View projected values</summary>
            <table><thead><tr><th>Period</th><th>{scenario?'Baseline':'Estimate'}</th>{scenario && <th>Scenario</th>}</tr></thead>
                <tbody>{base.forecast.map((p,i)=><tr key={i}><td>{p.x}</td><td>{number(p.y)}</td>{scenario && <td>{number(scenario.forecast[i].y)}</td>}</tr>)}</tbody>
            </table>
        </details>
    </div>
}

function Comparison({result}) {
    const [metric,setMetric] = useState('mean')
    return <>
        <div className="projection-heading">
            <h3>Impact by column</h3>
            <div className="lab-toggle">{['mean','total'].map(m=><button key={m} aria-pressed={m===metric} onClick={()=>setMetric(m)}>{m==='mean'?'Average':'Total'}</button>)}</div>
        </div>
        {Object.entries(result.original.metrics).map(([name,values])=>{
            const before = values[metric], after = result.mutated.metrics[name][metric]
            const delta = after - before
            // A shared zero line also shows direction when one or both values are negative.
            const low = Math.min(0,before,after)
            const range = Math.max(0,before,after) - low || 1
            const bar = v => ({width:Math.abs(v)/range*100+'%', left:(Math.min(0,v)-low)/range*100+'%', transformOrigin:v<0?'right':'left'})
            return <section className="impact" key={name} style={{'--zero':-low/range*100+'%'}}>
                <h3>{name} <small>{number(values.count)} recorded values</small></h3>
                {['Original','Scenario'].map((label,i)=><div key={label}>{label}
                    <span aria-hidden="true"><i style={bar(i?after:before)} /></span><strong>{number(i?after:before)}</strong>
                </div>)}
                <p>Change <b>{delta>0?'+':''}{number(delta)}</b> {before!==0 ? '('+number(delta/Math.abs(before)*100)+'%)' : '· No percentage from zero'}</p>
            </section>
        })}
        <details><summary>Review each adjustment</summary>
            {result.mutations_applied.map((s,i)=><p key={i}>{i+1}. {s.column} · {operations[s.operation]} {number(s.value)} · Average {number(s.before_mean)} → {number(s.after_mean)}</p>)}
        </details>
    </>
}

export default function Planning({scenario=false}) {
    const [params] = useSearchParams()
    const [files,setFiles] = useState(null)
    const [id,setId] = useState('')
    const [fields,setFields] = useState(null)
    const [x,setX] = useState('')
    const [y,setY] = useState('')
    const [aggregation,setAggregation] = useState('mean')
    const [periods,setPeriods] = useState(5)
    const [method,setMethod] = useState('linear')
    const [steps,setSteps] = useState([])
    const [project,setProject] = useState(!scenario)
    const [busy,setBusy] = useState(false)
    const [error,setError] = useState('')
    const [result,setResult] = useState(null)
    const output = useRef(null)
    const numeric = fields?.filter(c=>c.semantic_type==='numeric').map(c=>c.name) || []
    const times = fields?.filter(c=>['datetime','numeric'].includes(c.semantic_type)).map(c=>c.name) || []
    const measures = scenario ? [...new Set(steps.map(s=>s.column))] : numeric
    useEffect(()=>{
        let active = true
        getMyDatasets().then(data=>{
            if (!active) return
            setFiles(data)
            setId(data.find(d=>d.dataset_id===params.get('dataset'))?.dataset_id || data[0]?.dataset_id || '')
        }).catch(err=>{if(active) setError(detail(err))})
        return ()=>{active=false}
    },[params])
    useEffect(()=>{
        if (!id) return
        let active=true
        setFields(null)
        setError('')
        setResult(null)
        getSchema(id).then(schema=>{
            if (!active) return
            const list=schema.columns.filter(c=>c.null_count!==schema.total_rows)
            const time=list.find(c=>c.semantic_type==='datetime') || list.find(c=>c.semantic_type==='numeric' && /^(year|period|week|month|day|time)$/i.test(c.name))
            const nums=list.filter(c=>c.semantic_type==='numeric' && c.name!==time?.name)
            const preferred=nums.find(c=>/sales|revenue|profit|amount|cost|value/i.test(c.name)) || nums.find(c=>c.measure) || nums[0] || list.find(c=>c.semantic_type==='numeric')
            setFields(list)
            setSteps([adjustment(preferred?.name||'')])
            setX(time?.name===preferred?.name?'':time?.name||'')
            setY(preferred?.name||'')
            setAggregation(/sales|revenue|units|amount|orders/i.test(preferred?.name)?'sum':'mean')
        }).catch(err=>{if(active)setError(detail(err))})
        return ()=>{active=false}
    },[id])
    function updateSteps(next) {
        setSteps(next)
        if (!next.some(s=>s.column===y)) setY(next[0].column)
        if (next.some(s=>s.column===x)) setX('')
    }
    async function submit(e) {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        setResult(null)
        setError('')
        try {
            const data=scenario ? await runWhatIf(id,steps.map(s=>({...s,value:Number(s.value)})),project?x:null,project?y:null,periods,aggregation)
                : await forecastQuery(id,x,y,periods,method,aggregation)
            if(!data.success) setError(data.error || 'Check your selected columns.')
            else setResult(data)
        } catch(err){setError(detail(err))}
        finally{setBusy(false)}
    }
    useEffect(()=>{if(result)output.current?.scrollIntoView({block:'nearest'})},[result])
    const options = list=>list.map(name=><option key={name}>{name}</option>)
    const opposite = (scenario?'/forecast':'/what-if')+(id?'?dataset='+encodeURIComponent(id):'')
    return <section className="lab">
        <WorkspaceHeader section="Planning" title={scenario?'What if?':'Forecast'}
            subtitle={scenario?'Test changes in order on a copy. Missing values stay blank and other columns stay unchanged.':'Estimate future values from a date series, a numeric sequence or the order of your file.'}>
            <Link to={opposite}>{scenario?'Open Forecast':'Try What-If'} ↗</Link>
        </WorkspaceHeader>
        <form onSubmit={submit} onChange={()=>{setResult(null);setError('')}}>
            <fieldset disabled={busy}>
                {files?.length===0 ? <Link to="/upload">Upload your first dataset →</Link> : <label>Dataset
                    <select id="forecast-dataset" value={id} onChange={e=>setId(e.target.value)}>
                        {!files && <option>Loading files…</option>}
                        {files?.map(f=><option key={f.dataset_id} value={f.dataset_id}>{f.filename} · {number(f.row_count)} rows</option>)}
                    </select>
                </label>}
                {fields && !numeric.length && <p>This file needs a numeric column with recorded values. <Link to="/upload">Choose another file</Link></p>}
                {numeric.length>0 && <>
                    {scenario && <>
                        {steps.map((s,i)=>{
                            const change=patch=>updateSteps(steps.map((v,j)=>j===i?{...v,...patch}:v))
                            return <div className="lab-step" key={i}>
                                <label>Column {i+1}<select value={s.column} onChange={e=>change({column:e.target.value})}>{options(numeric)}</select></label>
                                <label>Adjustment<select value={s.operation} onChange={e=>change({operation:e.target.value})}>
                                    {Object.entries(operations).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
                                <label>Value<input type="number" required step="any" min={s.operation.endsWith('_pct')?0:undefined} value={s.value} onChange={e=>change({value:e.target.value})}/></label>
                                {steps.length>1 && <button type="button" aria-label={'Remove change '+(i+1)} onClick={()=>{updateSteps(steps.filter((_,j)=>i!==j));setResult(null);setError('')}}>×</button>}
                            </div>
                        })}
                        <div className="lab-row">
                            <button type="button" disabled={steps.length>=12} onClick={()=>{updateSteps([...steps,adjustment(numeric[0])]);setResult(null)}}>+ Add change</button>
                            <label className="lab-check"><input type="checkbox" checked={project} onChange={e=>setProject(e.target.checked)}/> Compare forecasts</label>
                        </div>
                    </>}
                    {project && <div className="lab-grid">
                        <label>Time axis<select id="forecast-x-col" value={x} onChange={e=>setX(e.target.value)}>
                            <option value="">File order</option>{options(times.filter(n=>scenario?!measures.includes(n):n!==y))}
                        </select></label>
                        <label>Measure<select id="forecast-y-col" value={y} onChange={e=>setY(e.target.value)}>{options(measures.filter(n=>n!==x))}</select></label>
                        {x && <label>Per period<select value={aggregation} onChange={e=>setAggregation(e.target.value)}><option value="mean">Average</option><option value="sum">Sum</option></select></label>}
                        {!scenario && <label>Model<select value={method} onChange={e=>setMethod(e.target.value)}><option value="linear">Linear trend</option><option value="moving_average">Moving average</option></select></label>}
                        <label>Periods ahead<select id="forecast-periods" value={periods} onChange={e=>setPeriods(+e.target.value)}>{options(Array.from({length:20},(_,i)=>i+1))}</select></label>
                    </div>}
                    <div className="lab-row">
                        <p>{project ? (x?'Repeated periods use the selected calculation.':'Each row represents one step.') : 'Your original data stays private and unchanged.'}</p>
                        <button id="run-forecast" type="submit">{busy?'Calculating…':scenario?'Run What-If →':'Run forecast →'}</button>
                    </div>
                </>}
            </fieldset>
            {error && <div role="alert" className="alert alert-error">{error}</div>}
        </form>
        {result && <article ref={output} aria-live="polite">
            {scenario && <Comparison result={result}/>}
            {project && <Projection base={scenario?result.original.forecast:result} scenario={scenario?result.mutated.forecast:null} measure={y}/>}
        </article>}
    </section>
}
