import React, {memo, useEffect, useRef} from 'react'
import FormulaCar from './FormulaCar'
import {usePlayback} from './TrackMotion'

// Two identical halves make the skyline loop without a visible join.
function Skyline() {
    return <svg viewBox="0 0 2400 120" preserveAspectRatio="none" className="skyline">
        <defs>
            <pattern id="office" width="11" height="9" patternUnits="userSpaceOnUse">
                <path d="M1 1h4v2H1zM7 1h2v2H7zM2 6h3v1H2z" fill="white"/>
            </pattern>
            <g id="district">
                {[54,87,40,65,95,49,24,65,83,108,70,46,52,40,97,60,66,36,78,42,93,76,53,34].map((h,i)=>
                    <g key={i} className="tower" transform={`translate(${i*50} ${120-h})`}>
                        <path d="M22 0v-12" stroke="currentColor" strokeWidth="2"/>
                        {h>80 && <circle cx="22" cy="-12" r="2" fill="#ff776b"/>}
                        <rect x="8" y="-4" width="28" height="8" fill="currentColor"/>
                        <rect width="46" height={h} fill="currentColor"/>
                        <rect x="4" y="4" width="34" height={h-6} fill="url(#office)" opacity={.1+.08*(i%4)}/>
                        {i%2===0 && <path d={`M2 ${h}V1h42`} fill="none" stroke={i%3?'var(--trail)':'var(--flare)'} strokeWidth="2"/>}
                    </g>)}
            </g>
        </defs>
        <use href="#district"/><use href="#district" x="1200"/>
    </svg>
}

const Circuit = memo(function Circuit() {
    return <div className="circuit" aria-hidden="true">
        <div className="grandstand"/>
        <Skyline/>
        <div className="floodlights"/>
        <div className="barrier"/>
        <div className="asphalt"/>
        <div className="kerb"/>
        <div className="car-position">
            <div className="tail-light"/>
            <FormulaCar/>
        </div>
    </div>
})

// Use the chart's actual selection for both the pit board and the car.
// No synthetic values are displayed between months or while seeking.
export default function RevenueReplay({values,months,month,setMonth,stopped,setStopped}) {
    const board = useRef(null)
    const {visible,reduced} = usePlayback(board,.55)
    const running = visible && !stopped && !reduced
    const last = values.length-1
    const index = month ?? last
    const total = values.reduce((sum,n)=>sum+n,0)
    const cumulative = values.slice(0,index+1).reduce((sum,n)=>sum+n,0)
    const progress = cumulative/total

    useEffect(()=>{
        if (!running) return
        const timer = setTimeout(()=>{
            if (month===last) {
                setStopped(true)
                setMonth(null)
            } else setMonth(month===null?0:month+1)
        }, month===null?250:1550)
        return ()=>clearTimeout(timer)
    },[month,last,running,setMonth,setStopped])

    function seek(direction) {
        setStopped(true)
        const next=month===null?(direction>0?0:last):month+direction
        setMonth(next<0 || next>last?null:next)
    }
    function play() {
        if(!visible) board.current.scrollIntoView({block:'center',behavior:'smooth'})
        if(!running && (month===null||month===last)) setMonth(0)
        setStopped(running)
    }
    return <div className="replay" ref={board} data-running={running}
        data-start={month===0}
        style={{'--position':(progress*100).toFixed(3)+'%'}} role="group" aria-label="Sample revenue replay">
        <Circuit/>
        <div className="replay-board">
            <div className="race-label"><span className="speed-mark"/>2025 · Revenue to date</div>
            <div className="replay-numbers">
                <b key={index}>{cumulative.toLocaleString('en-US')}</b>
                <span>{months[index]}<br/>{(progress*100).toFixed(1)}%</span>
            </div>
            <div className="replay-controls">
                <button onClick={()=>seek(-1)} aria-label="Previous month">‹</button>
                {!reduced && <button onClick={play} aria-label={running?'Pause revenue replay':'Play revenue replay'}>
                    <svg width="13" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <path d={running?'M2 1h4v14H2zM10 1h4v14h-4z':'M2 0 15 8 2 16z'}/>
                    </svg>{running?'Pause':month==null||month===last?'Replay':'Play'}
                </button>}
                <button onClick={()=>seek(1)} aria-label="Next month">›</button>
            </div>
        </div>
        <div className="finish" aria-hidden="true"/>
    </div>
}
