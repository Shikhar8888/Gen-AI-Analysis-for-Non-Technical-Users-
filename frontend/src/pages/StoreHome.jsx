import React, {useEffect, useState} from 'react'
import {Link, Navigate, useNavigate} from 'react-router-dom'
import {useAuth} from '../hooks/useAuth'
import {Gallery} from '../components/Explorer'
import WorkspaceGallery from '../components/WorkspaceGallery'
import {signInOptions} from '../api/auth'
import {sampleReport} from '../api/samples'

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')

function RevenuePreview() {
    const [values,setValues]=useState([])
    const [month,setMonth]=useState(null)
    const [error,setError]=useState(false)
    useEffect(()=>{
        let active=true
        sampleReport(0).then(report=>{
            if(active) setValues(report.cards.find(c=>c.visualization.chart_type==='line').data.map(row=>row.value))
        }).catch(()=>{if(active)setError(true)})
        return ()=>{active=false}
    },[])
    const total=values.reduce((a,b)=>a+b,0)
    const top=Math.max(...values)
    return <article className="revenue-preview" aria-label="Interactive sample revenue chart">
        <div className="preview-heading"><span>Sales report</span><small>Sample data</small></div>
        <div className="preview-stat">
            <span>Revenue · {month===null?'Full year':months[month]} 2025</span>
            <strong aria-live="polite">{values.length?(month===null?total:values[month]).toLocaleString('en-US'):'—'}</strong>
            {month!==null && <button onClick={()=>setMonth(null)}>Full year ↺</button>}
        </div>
        <div className="preview-bars">
            {error && <p>Open the demo to reload the chart.</p>}
            {values.map((value,i)=><button key={i} aria-label={months[i]+' revenue '+value}
                aria-pressed={month===i} data-peak={month===null&&value===top}
                onClick={()=>setMonth(month===i?null:i)} title={months[i]+' · '+value.toLocaleString('en-US')}>
                <i style={{height:84*value/top+'%',animationDelay:i*33+'ms'}}/><small>{months[i]}</small>
            </button>)}
        </div>
        <footer><small>{month===null?'Select a month to inspect':(100*values[month]/total).toFixed(1)+'% of the year'}</small>
            <Link to="/demo">View report ↗</Link></footer>
    </article>
}

export default function StoreHome() {
    const navigate=useNavigate()
    const {user,loading}=useAuth()
    useEffect(()=>{
        if (import.meta.env.VITE_API_URL && !loading && !user) signInOptions().catch(()=>{})
    },[loading,user])
    if(user) return <Navigate to="/dashboard" replace />
    return <>
        <header className="studio-cover" onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            if(e.dataTransfer.files[0]){
                window.pendingSpreadsheet=e.dataTransfer.files[0]
                navigate('/upload')
            }
        }}>
            <svg className="silk" viewBox="0 0 1000 550" preserveAspectRatio="none" aria-hidden="true">
                {Array.from({length:64},(_,i)=><path key={i} d={`M -20 ${425+i*3} C 220 ${520-i*2} 410 ${610+i} 580 ${335-i*4} S 860 ${-230+i*11} 1050 ${160+i*6}`}/>)}
            </svg>
            <div className="cover-inner">
                <div className="cover-copy">
                    <div className="eyebrow">Aether / Data studio</div>
                    <h1>Find the story<br/>in <em>your data.</em></h1>
                    <p>Drop in a spreadsheet. Ask a question in plain English and explore the numbers behind every chart.</p>
                    <div className="cover-links">
                        <Link to="/upload">Upload a dataset <span>↗</span></Link>
                        <Link to="/demo">Try a sample <span>→</span></Link>
                    </div>
                    {loading && <small role="status">Opening your workspace… Samples are ready now.</small>}
                </div>
                <RevenuePreview/>
            </div>
        </header>
        <Gallery/><WorkspaceGallery/>
    </>
}
