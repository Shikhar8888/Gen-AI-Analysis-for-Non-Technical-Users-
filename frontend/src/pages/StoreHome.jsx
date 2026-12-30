import React, { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { Gallery } from '../components/Explorer'
import WorkspaceGallery from '../components/WorkspaceGallery'
import { signInOptions } from '../api/auth'
import { sampleReport } from '../api/samples'
import car from '../assets/aether-midnight.webp'
import helmet from '../assets/aether-visor.webp'
import track from '../assets/aether-corner.webp'
import { TrackMotion, usePlayback } from '../components/TrackMotion'
import RevenueReplay from '../components/RevenueReplay'

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const features = [
    { image: car, label: 'AI data analysis', title: 'Data at', accent: 'full speed.',
        copy: 'Turn a spreadsheet into a dashboard with Aether AI. Ask questions in plain English and see the numbers behind each chart.',
        to: '/upload', action: 'Upload a dataset' },
    { image: helmet, label: 'Query & chat', title: 'Ask your', accent: 'next question.',
        copy: 'Find your top products, compare regions or follow a trend. Ask Gemini about the data in your file.',
        to: '/query', action: 'Ask a question' },
    { image: track, label: 'Forecasting', title: 'Look', accent: 'ahead.',
        copy: 'Project the next 20 periods from your data, then compare your forecast with a What-If scenario.',
        to: '/forecast', action: 'Build a forecast' },
]

function Arrow({back=false}) {
    return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        style={back?{transform:'rotate(180deg)'}:undefined} aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>
}

function RevenuePreview() {
    const [values,setValues] = useState([])
    const [month,setMonth] = useState(null)
    const [stopped,setStopped] = useState(false)
    function selectMonth(index) {
        setStopped(true)
        setMonth(index)
    }
    const [error,setError] = useState(false)
    useEffect(()=>{
        let active = true
        sampleReport(0).then(report=>{
            const line = report.cards.find(c=>c.visualization.chart_type==='line')
            if (active) setValues(line.data.map(row=>row.value))
        }).catch(()=>{if(active)setError(true)})
        return ()=>{active=false}
    },[])
    const total = values.reduce((a,b)=>a+b,0)
    const top = Math.max(...values)
    return <section className="telemetry" aria-label="Interactive sample revenue chart">
        <div className="telemetry-inner">
            <div className="preview-stat">
                <div className="race-label"><i/>Sample data / {month===null?'2025':months[month]+' 2025'}</div>
                <div aria-live={stopped?'polite':'off'}><strong key={String(month)+total}>{values.length?(month===null?total:values[month]).toLocaleString('en-US'):'—'}</strong> Revenue</div>
            </div>
            <div className="preview-bars">
                {error && <p>Open the sample report to retry.</p>}
                {values.map((value,i)=><button key={i} aria-label={months[i]+' revenue '+value}
                    aria-pressed={month===i} data-peak={month===null&&value===top}
                    onClick={()=>selectMonth(month===i?null:i)} title={months[i]+' · '+value.toLocaleString('en-US')}>
                    <i style={{height:70*value/top+'%',animationDelay:i*30+'ms'}}/><small>{months[i]}</small>
                </button>)}
            </div>
            <div className="telemetry-info">
                {month===null ? <><small>Peak month</small><b>{values.length?months[values.indexOf(top)]+' · '+top.toLocaleString('en-US'):'—'}</b></>
                    : <><small>{(100*values[month]/total).toFixed(1)}% of total</small><button onClick={()=>selectMonth(null)}>Full year ↺</button></>}
            </div>
            <Link className="telemetry-link" to="/demo">View report <Arrow/></Link>
        </div>
        {values.length===12 && <RevenueReplay {...{months,values,month,setMonth,stopped,setStopped}}/>}
    </section>
}

function Showcase({loading}) {
    const navigate = useNavigate()
    const container = useRef(null)
    const {paused,setPaused,reduced,playing,visible} = usePlayback(container)
    const [boost,setBoost] = useState(false)
    useEffect(()=>{
        if (!boost) return
        if (reduced || !visible) {setBoost(false); return}
        const timeout = setTimeout(()=>setBoost(false),2500)
        return ()=>clearTimeout(timeout)
    },[boost,reduced,visible])
    const [index, setIndex] = useState(0)
    const [hovering,setHovering] = useState(false)
    const [dragging,setDragging] = useState(false)
    const gesture = useRef(null)
    const feature = features[index]
    const step = direction=>setIndex(i=>(i+direction+features.length)%features.length)
    const advancing = playing && !hovering && !dragging && !boost
    return <header className="race-cover" data-slide={index} data-dragging={dragging} data-boost={boost} ref={container}
        data-playing={playing} data-advancing={advancing}
        onFocus={e=>{if(e.target.matches(':focus-visible')) setPaused(true)}}
        onKeyDown={e=>{
            if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
                e.preventDefault()
                step(e.key==='ArrowRight'?1:-1)
                setPaused(true)
            }
        }}
        aria-label="Aether AI features" aria-roledescription="carousel"
        onTouchStart={e=>{gesture.current=e.touches[0]}}
        onTouchEnd={e=>{
            const start=gesture.current, end=e.changedTouches[0]
            if(!start || !end)return
            const dx=start.clientX-end.clientX
            if(Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(start.clientY-end.clientY))step(Math.sign(dx))
            gesture.current=null
        }}
        onDragOver={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))setDragging(true)}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDragging(false)}}
        onDrop={e=>{
            e.preventDefault()
            setDragging(false)
            if(e.dataTransfer.files[0]){
                window.pendingSpreadsheet=e.dataTransfer.files[0]
                navigate('/upload')
            }
        }}>
        <div className="race-photo" aria-hidden="true">
            {features.map(({image},i)=><img alt="" src={image} key={image} className={i===index?'current':''}
                fetchPriority={i===index?'high':'low'} draggable={false}/>)}
            <TrackMotion scene={index} playing={playing || (boost && visible && !reduced)} boost={boost}/>
        </div>
        <div className="race-wipe" key={'wipe'+index} aria-hidden="true"/>
        <div className="race-inner">
            <div aria-live={advancing?'off':'polite'} aria-atomic="true">
                <div className="race-copy">
                    <div className="race-label"><span className="speed-mark"/>{feature.label}</div>
                    <h1 key={index} aria-label={feature.title+' '+feature.accent}>
                        <span>{feature.title}</span>
                        <em aria-hidden="true">{[...feature.accent].map((letter,i)=>
                            <i key={i} style={{'--order':i}}>{letter===' '?'\u00a0':letter}</i>)}</em>
                    </h1>
                    <p key={'intro'+index}>{feature.copy}</p>
                    <div className="race-actions" onPointerEnter={()=>setHovering(true)} onPointerLeave={()=>setHovering(false)}>
                        <Link to={feature.to}>{feature.action} <Arrow/></Link>
                        <Link to="/demo"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="currentColor"><path d="M5 2 18 10 5 18Z"/></svg>Try a sample</Link>
                    </div>
                </div>
            </div>
            {loading && <small role="status">Opening your workspace…</small>}
            <div className="race-controls">
                <div className="slide-meter">
                    <span>0{index+1}</span>
                    {features.map(({label},i)=><button key={label} aria-label={'Show '+label} aria-pressed={index===i} onClick={()=>setIndex(i)}>
                        {index===i && <i onAnimationEnd={event=>{if(event.animationName==='lap-clock' && advancing)step(1)}}/>}
                    </button>)}
                    <span>0{features.length}</span>
                </div>
                {!reduced && <button className="motion-toggle" aria-label={paused?'Play slideshow':'Pause slideshow'}
                    onClick={()=>{setBoost(false);setPaused(value=>!value)}}>
                    <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path d={paused?'M4 2 18 10 4 18Z':'M4 3h4v14H4zM12 3h4v14h-4z'}/>
                    </svg>
                </button>}
                {!reduced && <button className="boost" aria-label="Boost visual effects" aria-pressed={boost}
                    onClick={()=>setBoost(!boost)}>
                    <svg viewBox="0 0 34 16" width="30" height="16" fill="currentColor" aria-hidden="true">
                        {[0,10,20].map(x=><path key={x} d={`M${x} 1h6l6 7-6 7h-6l6-7z`}/>)}
                    </svg>
                    <span>Boost</span>
                </button>}
                <button onClick={()=>step(-1)} aria-label="Previous feature"><Arrow back/></button>
                <button onClick={()=>step(1)} aria-label="Next feature"><Arrow/></button>
            </div>
        </div>
    </header>
}

export default function StoreHome() {
    const {user,loading}=useAuth()
    useEffect(()=>{
        if (import.meta.env.VITE_API_URL && !loading && !user) signInOptions().catch(()=>{})
    },[loading,user])
    if(user) return <Navigate to="/dashboard" replace />
    return <>
        <Showcase loading={loading}/>
        <RevenuePreview/>
        <Gallery/><WorkspaceGallery/>
        <footer className="race-footer"><span>Aether AI · Data Analytics Platform</span><a href="#top">Back to top ↑</a></footer>
    </>
}
