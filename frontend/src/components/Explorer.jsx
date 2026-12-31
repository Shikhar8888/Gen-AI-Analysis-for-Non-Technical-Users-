import WorkspaceHeader from './WorkspaceHeader'
import React, {useState, useEffect, useRef} from 'react'
import {Link, useSearchParams, useLocation} from 'react-router-dom'
import api from '../api/axiosClient'
import {sampleCSV, sampleReport, templates} from '../api/samples'
import {getMyDatasets} from '../api/datasets'
import {useAuth} from '../hooks/useAuth'
import {DashboardContext} from '../context/DashboardContext'
import ChartRenderer from './ChartRenderer'

export const guides = {
    'ai-excel-analyzer': ['Excel analyzer',0,'Explore revenue by product, then try the same breakdown with your own workbook.'],
    'free-csv-visualizer': ['CSV visualizer',1,'Compare cohorts, change the measure and download the raw example.'],
    'chat-with-excel': ['Chat with Excel',3,'Explore working hours here. Sign in to ask follow-up questions about your spreadsheet.'],
    'ai-graph-generator': ['Graph generator',2,'Switch between charts and compare views across formats.'],
    'automatic-dashboard-generator': ['Dashboard generator',8,'Track signups by plan and month, all in one view.'],
    'sales-data-analyzer': ['Sales analysis',4,'Explore orders by channel and find the busiest months.'],
    'ai-data-cleaning': ['Data quality check',6,'Check for repeated entries and missing values. Open Cleaning after uploading to fix them.'],
    'excel-to-pdf-report': ['Spreadsheet to PDF',5,'Set your filters, choose Print report and save as PDF.']
}

export function Gallery() {
    const [items,setItems] = useState(null)
    useEffect(()=>{
        let active = true
        templates().then(rows=>{if(active)setItems(rows)}).catch(()=>{if(active)setItems([])})
        return ()=>{active=false}
    },[])

    return <section className="sample-gallery" id="examples" aria-labelledby="samples-title">
        <h2 id="samples-title">Sample datasets</h2>
        {items?.length ? <div className="template-grid">{items.map((t,i)=><Link key={t.name} to={'/demo?sample='+i}>
            <small><i aria-hidden="true">{String(i+1).padStart(2,'0')}</i>{t.name}</small>
            <strong>{t.metric} by {t.dimension.toLowerCase()}</strong>
            <span aria-hidden="true">↗</span>
        </Link>)}</div> : <p role="status">{items?'Sample files are unavailable right now.':'Loading sample files…'}</p>}
        <nav className="guide-links" aria-label="Analysis guides">{Object.entries(guides).map(([url,[title]])=><Link key={url} to={'/'+url}>{title}</Link>)}</nav>
    </section>
}

export default function Explorer({fileId}) {
    const {user} = useAuth()
    const board = React.useContext(DashboardContext)
    const {pathname} = useLocation()
    const [params,setParams] = useSearchParams()
    const guide = guides[pathname.slice(1)]
    const file = fileId || params.get('dataset')
    const demo = !file
    const sample = Number(params.get('sample') ?? guide?.[1] ?? 0)
    const [files,setFiles] = useState([])
    const [opts,setOpts] = useState(()=>{try{return JSON.parse(params.get('reuse')||'{}')}catch{return {}}})
    const [report,setReport] = useState(null)
    const [error,setError] = useState('')
    const [pending,setPending] = useState(false)
    const [pinned,setPinned] = useState(false)
    const [examples,setExamples] = useState([])
    const [brand,setBrand] = useState('')
    const anchor=useRef(null)

    useEffect(()=>{
        if (user) getMyDatasets().then(setFiles).catch(()=>{})
        if (demo) templates().then(setExamples).catch(()=>{})
        if (fileId) anchor.current?.scrollIntoView({block:'start'})
    },[user,fileId,demo])
    useEffect(()=>{
        let active=true
        setPending(true)
        setError('')
        setPinned(false)
        const request = demo ? sampleReport(sample, opts)
            : api.post('/studio/overview/'+encodeURIComponent(file),opts).then(r=>r.data)
        request.then(data=>{if(active)setReport(data)})
            .catch(e=>{if(active){setReport(null); setError(typeof e.response?.data?.detail === 'string'?e.response.data.detail:'Could not open this report. Try again.')}})
            .finally(()=>{if(active)setPending(false)})
        return ()=>{active=false}
    },[sample,file,opts])
    const settings=report?.settings
    const change=(key,value)=>setOpts({...settings,[key]:value,...(key==='category'?{value:null}:{}),
        ...(key==='metric'?{method:null,category:settings.category===value?null:settings.category,value:null}:{})})
    const title=demo ? (examples[sample]?.name||'Loading')+' sample' : files.find(f=>f.dataset_id===file)?.filename || 'Your spreadsheet'
    const selector=(label,key,list,blank)=><label>{label}<select value={settings[key]??''} onChange={e=>change(key,e.target.value)}>
        {blank&&<option value="">{blank}</option>}{list.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
    return <section className="explorer" ref={anchor}>
        {fileId ? <>
            <div className="eyebrow">Instant report · Full file</div>
            <h2>{brand || title}</h2>
        </> : <WorkspaceHeader section={demo?'Sample report · Synthetic data':'Instant report · Full file'}
            title={brand || guide?.[0] || title} subtitle={guide?.[2]}/>}
        <div className="controls no-print sky-panel">
            {demo && <label>Sample file<select value={sample} onChange={e=>{setOpts({});setReport(null);setParams({sample:e.target.value})}}>
                {examples.map((t,i)=><option key={i} value={i}>{t.name}</option>)}</select></label>}
            {!demo && files.length>1 && <label>Reuse filters on another file<select value={file} onChange={e=>{
                const url='/overview?dataset='+e.target.value
                if(fileId){window.location.assign(url+'&reuse='+encodeURIComponent(JSON.stringify(settings||{})));return}
                setReport(null);setOpts(settings||{});setParams({dataset:e.target.value})
            }}>{files.map(f=><option key={f.dataset_id} value={f.dataset_id}>{f.filename}</option>)}</select></label>}
            <button onClick={()=>setOpts({})}>Reset filters</button>
            {demo && <a href={sampleCSV(sample)} download={'aether-'+sample+'.csv'}>Sample CSV ↓</a>}
            <Link className="hot" to="/upload">Upload a file ↗</Link>
        </div>
        {error && <p role="alert">{error}</p>}
        {pending && <div role="status" className="shimmer">Calculating across the file…</div>}
        {report && <div aria-busy={pending}>
            <fieldset className="controls no-print" disabled={pending}>
                {selector('Measure','metric',report.metrics,'Row count')}
                {settings.metric && selector('Calculate','method',['sum','mean','median','count'])}
                {selector('Group by','category',report.categories.filter(c=>c!==settings.metric),'None')}
                {settings.category && <label>Filter<select aria-label="Filter" value={settings.value===null?-1:report.values.indexOf(settings.value)} onChange={e=>change('value',report.values[e.target.value]??null)}>
                    <option value="-1">All values</option>{report.values.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>}
                {selector('Timeline','date',report.dates,'None')}
            </fieldset>
            <p className="report-scope">{title} · {report.total.toLocaleString()} source rows {settings.value!==null?' · '+settings.category+' = '+settings.value:''} · Numeric summaries skip missing values.</p>
            <div className="stats">{report.stats.map(([name,val])=><div key={name}><small>{name}</small><b key={val} title={String(val)}>{val?.toLocaleString(undefined,{maximumFractionDigits:4})??'—'}</b></div>)}</div>
            <div className="plot-grid">{report.cards.map(card=><article key={card.query}><h3>{card.query}</h3>
                <ChartRenderer data={card.data} visualization={card.visualization} compact/>
                {card.data.length>0 && <details><summary>See exact values</summary><table><tbody>{card.data.map((row,i)=><tr key={i}><th>{row.group}</th><td>{row.value??'—'}</td></tr>)}</tbody></table></details>}
            </article>)}</div>
            {report.notes.length>0 && <aside className="notes"><h3>What stands out</h3>{report.notes.map(n=><p key={n}>{n}</p>)}</aside>}
            <div className="controls no-print">
                <label>Report heading<input placeholder="Your business name" value={brand} maxLength={75} onChange={e=>setBrand(e.target.value)}/></label>
                <button onClick={()=>window.print()}>Print report / PDF</button>
                {!demo && board && <button disabled={pending||pinned} onClick={()=>{
                    report.cards.forEach(card=>board.addPanel({...card,source:file,settings,query:card.query+(settings.value!==null?' · '+settings.value:'')}));setPinned(true)
                }}>{pinned?'Pinned ✓':'Pin charts'}</button>}
                {pinned && <Link to="/dashboard">Dashboard ↗</Link>}
                {!demo && <Link className="hot" to={'/query?dataset='+file+'&rerun='+encodeURIComponent(report.question)}>Ask Gemini ↗</Link>}
            </div>
        </div>}
    </section>
}
