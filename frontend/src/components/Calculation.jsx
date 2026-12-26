import React,{useState} from 'react'
import {Link} from 'react-router-dom'
import {createSchedule} from '../api/reports'

export function Calculation({audit:a}){
    if(!a)return null
    return <details className="math"><summary>How was this calculated?</summary>
        <p>{a.matched.toLocaleString()} of {a.rows.toLocaleString()} rows matched before grouping and ranking.</p>
        <p>{a.method} {a.columns.join(', ')} {a.groups.length>0?' · grouped by '+a.groups.join(', '):''}
        {a.grain!=='none'?' · '+a.grain:''}{a.limit?' · limit '+a.limit:''}{a.percent?' · share of all matching groups':''}</p>
        {a.measures.map(m=><p key={m.label}>{m.label} = {m.statistic}({m.column})</p>)}
        {a.filters.map((f,i)=><p key={i}>Filter · {f.column} {f.comparison} {f.value}</p>)}
        {Object.entries(a.missing).map(([k,v])=>v>0&&<p key={k}>{k} · {v} missing values in matching rows</p>)}
        <small>Row counts include blanks. Numeric aggregates skip missing values. Correlation uses complete pairs.</small>
    </details>
}
export function Schedule({dataset,question}){
    const [period,setPeriod]=useState('weekly')
    const [status,setStatus]=useState('')
    return <details className="math"><summary>Schedule an in-app summary</summary>
        <p>This repeats your question independently on this file, without chat history. Include any filters in the question. Each run uses one query.</p>
        <div className="controls"><select aria-label="Frequency" value={period} onChange={e=>setPeriod(e.target.value)}>
            {['daily','weekly','monthly'].map(k=><option key={k}>{k}</option>)}</select>
        <button disabled={status==='Saving…'||status==='Scheduled'} onClick={async()=>{
            setStatus('Saving…')
            try{await createSchedule(dataset,question,period);setStatus('Scheduled')}catch{setStatus('Could not schedule. Check your five-report limit.')}
        }}>Schedule</button><span role="status">{status}</span><Link to="/workspace">Open reports ↗</Link></div>
    </details>
}
