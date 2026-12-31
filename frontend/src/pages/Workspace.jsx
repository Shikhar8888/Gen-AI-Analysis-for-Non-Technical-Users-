import WorkspaceHeader from '../components/WorkspaceHeader'
import React,{useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import api from '../api/axiosClient'
import ChartRenderer from '../components/ChartRenderer'
import {useDashboard} from '../hooks/useDashboard'
import {getSchedules,deleteSchedule} from '../api/reports'
import {getMyDatasets} from '../api/datasets'
import {askQuery} from '../api/queries'

function Snapshot({item,copy}){
    return <section className="explorer"><div className="eyebrow">READ-ONLY SNAPSHOT · {item.sender?'FROM '+item.sender:'EXPIRES '+item.expires?.slice(0,10)}</div>
        <h2>{item.title}</h2><div className="plot-grid">{item.charts.map((chart,i)=>{
            const panel={data:chart.points,query:chart.title,visualization:{chart_type:chart.kind,x_axis:'group',y_axis:'value'}}
            return <article key={i}><h3>{chart.title}</h3><ChartRenderer data={panel.data} visualization={panel.visualization} compact/>
            {copy&&<button className="pill" onClick={()=>copy(panel)}>Pin a copy</button>}</article>
        })}</div></section>
}

function PublicReport(){
    const [item,setItem]=useState(null)
    const [error,setError]=useState(false)
    useEffect(()=>{
        api.get('/studio/public/'+encodeURIComponent(location.hash.slice(1))).then(r=>setItem(r.data)).catch(()=>setError(true))
    },[])
    return error?<p role="alert">This report is private, revoked or expired.</p>:item?<Snapshot item={item}/>:<p>Opening report…</p>
}

function Library(){
    const {panels,addPanel,sync}=useDashboard()
    const [selected,select]=useState([])
    const [title,setTitle]=useState('Weekly review')
    const [viewer,setViewer]=useState('')
    const [state,setState]=useState(null)
    const [info,setInfo]=useState('')
    const [busy,setBusy]=useState(false)
    const [source,setSource]=useState('')
    async function reload(){
        const [shares,reports,inbox,billing,files]=await Promise.all([api.get('/studio/shares'),getSchedules(),api.get('/studio/inbox'),api.get('/connect/membership'),getMyDatasets()])
        setState({...shares.data,reports,inbox:inbox.data,billing:billing.data,files})
    }
    useEffect(()=>{reload().catch(()=>setInfo('Could not load your library. Reload to retry.'))},[])
    async function perform(action,message){
        setBusy(true);setInfo('')
        try{await action();await reload();setInfo(message)}
        catch(e){const detail=e.response?.data?.detail;setInfo(typeof detail==='string'?detail:e.message||'Please try again.')}
        finally{setBusy(false)}
    }
    const chosen=panels.filter(p=>selected.includes(p.id))
    function chart(p){
        const v=p.visualization
        const rows=v.plot_data||p.data
        if(!['bar','line','pie'].includes(v.chart_type)||v.series?.length>1||!rows.length||rows.length>120||rows.length<(v.row_count||0))return null
        return {title:p.title||p.query,kind:v.chart_type,points:rows.map(r=>({group:String(r[v.x_axis]),value:r[v.y_axis]}))}
    }
    const charts=chosen.map(chart)
    async function replay(){
        const fresh=[]
        for(const panel of chosen){
            if(panel.settings){
                const {data}=await api.post('/studio/overview/'+source,panel.settings)
                const match=data.cards.find(c=>c.query===panel.query.split(' · ')[0])
                if(!match)throw Error('The selected file has different columns.')
                fresh.push({...match,query:panel.query,settings:panel.settings})
            }else{
                const answer=await askQuery(source,panel.query)
                if(!answer.success)throw Error(answer.errors?.join(' '))
                fresh.push({query:panel.query,data:answer.result.data,visualization:answer.visualization,insights:answer.insights})
            }
        }
        fresh.forEach(panel=>addPanel({...panel,source}))
        select([])
    }
    function pay(plan){perform(async()=>{const r=await api.post('/connect/checkout/'+plan);location.assign(r.data.url)},'Opening Stripe…')}
    const url=token=>location.origin+'/snapshot#'+token
    return <section className="explorer library">
        <WorkspaceHeader section="Workspace" title="Reports &" accent="sharing" subtitle={sync}/>
        <p role="status">{info}</p>
        {state&&<>
        <article><h2>Reuse your dashboard</h2>
        <p>Select pinned charts, then choose a new source or share a snapshot. Replaying a question sends it to Gemini without its chat history.</p>
        {!panels.length&&<Link to="/upload">Upload a spreadsheet and pin your first charts ↗</Link>}
        {panels.map(p=><label className="panel-row" key={p.id}><input type="checkbox" checked={selected.includes(p.id)}
            onChange={e=>select(e.target.checked?[...selected,p.id]:selected.filter(i=>i!==p.id))}/>{p.title||p.query} · {p.visualization.chart_type}</label>)}
        <div className="controls"><select aria-label="New source" value={source} onChange={e=>setSource(e.target.value)}>
            <option value="">Choose another dataset</option>{state.files.map(f=><option key={f.dataset_id} value={f.dataset_id}>{f.filename}</option>)}</select>
            <button disabled={busy||!source||!chosen.length||chosen.some(p=>!p.source)} onClick={()=>perform(replay,'Added fresh copies to your dashboard.')}>Recalculate &amp; pin</button><Link to="/dashboard">View dashboard ↗</Link></div>
        <h3>Share selected charts</h3><p>Share up to ten single-series bar, line or donut charts with up to 120 points each. Titles, labels and values are included. Links expire in seven days. Anyone with a public link can view and copy its contents.</p>
        <div className="controls"><label>Title<input maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
            <label>Team recipient<input placeholder="Blank for public link" value={viewer} onChange={e=>setViewer(e.target.value)}/></label>
            <button disabled={busy||!charts.length||charts.length>10||charts.includes(null)||!title.trim()} className="hot" onClick={()=>perform(async()=>{
                await api.post('/studio/shares',{title,charts,viewer:viewer.trim()});select([])
            },viewer.trim()?'Delivered to their workspace.':'Public link created below.')}>{viewer.trim()?'Send privately':'Create public link'}</button></div>
        {charts.includes(null)&&<p>One of these charts cannot be shared. Choose a complete single series.</p>}
        {state.sent.map(s=><div className="controls" key={s.token}>{s.title} · {s.private?'Private':'Public'} · expires {s.expires.slice(0,10)}
            {!s.private&&<><a href={url(s.token)}>Preview ↗</a><button onClick={()=>perform(()=>navigator.clipboard.writeText(url(s.token)),'Link copied')}>Copy link</button></>}
            <button disabled={busy} onClick={()=>perform(()=>api.delete('/studio/shares/'+s.token),'Access revoked')}>Revoke</button></div>)}
        </article>
        {state.received.map((item,i)=><Snapshot key={i} item={item} copy={addPanel}/>)}
        <article><h2>Scheduled reports</h2><p>Latest summary per schedule. Due reports run while the service is awake. Monthly means every 30 days. <Link to="/query">Schedule from Query ↗</Link></p>
        {state.reports.map(s=>{
            const d=state.inbox.find(i=>i.id===s.id)
            return <div className="controls" key={s.id}><b>{s.frequency} · {s.query}</b><span>{!s.is_active?'Source removed':d?d.updated.slice(0,10)+' · '+d.message:'Waiting for first run'}</span>
                <button disabled={busy} onClick={()=>perform(()=>deleteSchedule(s.id),'Schedule removed')}>Remove</button></div>
        })}</article>
        {state.billing.billing&&<article><h2>Plan · {state.billing.tier}</h2><p>Daily question allowances are 10 free, 50 Pro and 200 Business. Review pricing in Stripe before subscribing.</p>
            <div className="controls">{state.billing.tier==='free'&&['pro','business'].map(t=><button key={t} onClick={()=>pay(t)}>Review {t}</button>)}
            {state.billing.customer&&<button onClick={()=>pay('portal')}>Manage billing</button>}</div></article>}
        </>}
    </section>
}
export default function Workspace({shared}){return shared?<PublicReport/>:<Library/>}
