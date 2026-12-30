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
    const prefix = React.useId()
    useEffect(()=>{
        let active = true
        templates().then(rows=>{if(active)setItems(rows)}).catch(()=>{if(active)setItems([])})
        return ()=>{active=false}
    },[])

    // Decorative wire sculptures. None of these paths encode sample values.
    const designs = [
        ['M-45 0 Q-44 -35 -5 -34 T45 0 Q36 31 0 29 T-45 0Z', n=>`rotate(${n*9}) translate(${n*.8-7} 0)`],
        ['M0 -49 A49 49 0 1 1 0 49 A49 49 0 1 1 0 -49', n=>`rotate(32) scale(${(n+1)/18} 1)`],
        ['M0 -25 50 0 0 25 -50 0Z', n=>`translate(0 ${n*3-25}) rotate(${n*2-17})`],
        ['M-55 4 Q-29 -52 0 0 T55 -7', n=>`rotate(-24) translate(0 ${n*3-25})`],
        ['M-37 -37 H37 V37 H-37Z', n=>`rotate(${n*4}) scale(${1-n*.044})`],
        ['M0 -21 Q-27 -46 0 -51 Q29 -39 0 -21Z', n=>`rotate(${n*20}) scale(.62 1)`],
        ['M-36 0 A36 19 0 1 0 36 0 A36 19 0 1 0 -36 0', n=>`rotate(-32) translate(0 ${n*3.5-30})`],
        ['M-47 15 -16 -24 18 4 46 -18 22 22 -13 -4Z', n=>`translate(0 ${n*2.6-21}) skewX(${n-9})`],
        ['M-31 -21 14 -21 14 24 M-31 24 14 -21', n=>`translate(${n*3-20} ${27-n*3})`],
    ]
    function sculpture(index) {
        const [path,transform] = designs[index%designs.length]
        const id = prefix+'-art-'+index
        return <svg className="sample-art" viewBox="-60 -60 120 120" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-45" y1="-20" x2="45" y2="25">
                    <stop stopColor="var(--glint)"/><stop offset=".5" stopColor="var(--pulse)"/>
                    <stop offset="1" stopColor="var(--flare)"/>
                </linearGradient>
            </defs>
            <g stroke={`url(#${id})`} strokeWidth="1.45" fill="none" strokeLinejoin="round" strokeLinecap="round">
                {Array.from({length:18},(_,n)=><path key={n} d={path} transform={transform(n)} opacity={.38+n*.036}/>)}
            </g>
        </svg>
    }

    return <section className="sample-gallery" id="examples" aria-labelledby="samples-title">
        <div className="eyebrow">Sample library</div><h2 id="samples-title">Explore a dataset<span>.</span></h2>
        {items?.length ? <div className="template-grid">{items.map((t,i)=><Link key={t.name} to={'/demo?sample='+i}>
            {sculpture(i)}
            <small><i aria-hidden="true">{String(i+1).padStart(2,'0')}</i>{t.name}</small>
            <strong>{t.metric} <br/>by {t.dimension.toLowerCase()}</strong>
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
        <div className="eyebrow">{demo?'INTERACTIVE DEMO / SYNTHETIC DATA':'INSTANT REPORT / FULL FILE'}</div>
        <h1>{brand || guide?.[0] || title}</h1>
        {guide && <p>{guide[2]}</p>}
        <div className="controls no-print">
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
