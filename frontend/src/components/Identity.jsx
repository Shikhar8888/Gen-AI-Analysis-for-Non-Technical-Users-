import React, {useEffect, useState} from 'react'
import {useAuth} from '../hooks/useAuth'
import {useReducedMotion} from './TrackMotion'

export const platform = 'Aether AI · Data Analytics Platform'

export function Identity({mark = true}) {
    return <span className="identity">
        {mark && <svg viewBox="0 0 48 30" aria-hidden="true" className="identity-mark" fill="currentColor">
            <path d="M2 28 23 2h10L12 28z"/>
            <path d="M15 28 35 3l11 25H34l-3-8-6 8z"/>
        </svg>}
        <span className="identity-type">
            <span className="identity-name">Aether <b>AI</b></span>
            <span className="identity-description">Data Analytics Platform</span>
        </span>
    </span>
}

// React Router can remount during sign-in. Keep the opening tied to the
// verified session, independent of page changes, redirects and lazy routes.
export function BrandOpening() {
    const {user,loading}=useAuth()
    if (loading) return null
    return <Entrance key={user?.id ?? 'guest'} user={user}/>
}

function Entrance({user}) {
    const reduced=useReducedMotion()
    const [done,setDone]=useState(reduced)
    const [revealing,setRevealing]=useState(false)
    useEffect(()=>{
        if (done) return
        if (reduced) {setDone(true); return}
        const finish=()=>setDone(true)
        const fallback=window.setTimeout(finish,2550)
        window.addEventListener('keydown',finish)
        window.addEventListener('wheel',finish,{passive:true})
        window.addEventListener('touchmove',finish,{passive:true})
        return ()=>{
            window.clearTimeout(fallback)
            window.removeEventListener('keydown',finish)
            window.removeEventListener('wheel',finish)
            window.removeEventListener('touchmove',finish)
        }
    },[done,reduced])
    if (done || reduced) return null
    return <button type="button" className="brand-opening" data-session={user?'workspace':'guest'} data-reveal={revealing}
        aria-label="Skip Aether AI introduction" onClick={()=>setDone(true)}
        onAnimationEnd={event=>{
            if (event.target!==event.currentTarget) return
            if (revealing) setDone(true)
            else setRevealing(true)
        }}>
        <svg className="opening-waves" viewBox="0 -95 1400 640" preserveAspectRatio="none" aria-hidden="true">
            <defs>
                <linearGradient id="signal">
                    <stop stopColor="var(--race)"/>
                    <stop offset=".5" stopColor="white" stopOpacity=".22"/>
                    <stop offset="1" stopColor="var(--race)"/>
                </linearGradient>
            </defs>
            <g fill="none" stroke="url(#signal)" strokeWidth="1.25">
                {Array.from({length:23},(_,i)=>
                    <path key={i} opacity={.08+i*.018}
                        d={`M-40 ${290+i*5} C185 ${-150+i*16} 320 ${660-i*8} 730 ${270+i*3} S1220 ${-145+i*18} 1450 ${165+i*8}`}/>)}
            </g>
        </svg>
        <span className="opening-center">
            <Identity/>
            {user && <span className="opening-welcome">Welcome, <strong>{user.username}</strong></span>}
        </span>
        <span className="opening-skip">Skip <span aria-hidden="true">↓</span></span>
    </button>
}
