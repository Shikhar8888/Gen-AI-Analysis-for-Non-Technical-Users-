import React, {memo, useEffect, useRef} from 'react'
import FormulaCar from './FormulaCar'
import {usePlayback} from './TrackMotion'

const Circuit = memo(function Circuit() {
    return <div className="circuit" aria-hidden="true">
        <div className="grandstand"/>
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
