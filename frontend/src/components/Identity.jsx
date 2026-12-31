import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react'
import {useAuth} from '../hooks/useAuth'

export const platform = 'Aether AI · Data Analytics Platform'

export function AetherMark() {
    return <svg className="aether-symbol" viewBox="0 0 48 44" fill="currentColor" aria-hidden="true">
        <path d="M1 38 20 5a5 5 0 0 1 8.7 0L31 9 14 38H1Z"/>
        <path d="m33 13 14 25H35L27 24z" opacity=".8"/>
        <path d="m18 38 7-11 6 11z" opacity=".55"/>
    </svg>
}

export function Identity() {
    return <span className="identity">
        <AetherMark/>
        <span className="identity-type">
            <span className="identity-name">Aether AI</span>
            <span className="identity-description">Data Analytics Platform</span>
        </span>
    </span>
}

const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribe(listener) {
    motion.addEventListener('change',listener)
    return () => motion.removeEventListener('change',listener)
}

// The router remounts after authentication. A verified identity change is the
// only event that should replay the opening while navigating within the app.
export function BrandOpening() {
    const {user, loading} = useAuth()
    const signedIn = useRef(false)
    useEffect(() => {
        if (user) signedIn.current = true
    }, [user])
    // Signing out should take the user straight to the form.
    if (loading || (!user && signedIn.current)) return null
    return <Opening key={user?.id ?? 'guest'} user={user}/>
}

function Opening({user}) {
    const reduced = useSyncExternalStore(subscribe, () => motion.matches)
    const [done,setDone] = useState(reduced)
    const [revealing,setRevealing] = useState(false)
    useEffect(() => {
        if (done) return
        if (reduced) { setDone(true); return }
        const skip = () => setDone(true)
        const fallback = window.setTimeout(skip, 2700)
        window.addEventListener('keydown',skip)
        window.addEventListener('wheel',skip,{passive:true})
        window.addEventListener('touchmove',skip,{passive:true})
        return () => {
            window.clearTimeout(fallback)
            window.removeEventListener('keydown',skip)
            window.removeEventListener('wheel',skip)
            window.removeEventListener('touchmove',skip)
        }
    }, [done,reduced])
    if (done || reduced) return null

    return <button type="button" className="brand-opening" data-session={user ? 'workspace' : 'guest'}
        data-reveal={revealing} aria-label="Skip Aether AI introduction" onClick={() => setDone(true)}
        onAnimationEnd={event => {
            if (event.target !== event.currentTarget) return
            if (revealing) setDone(true)
            else setRevealing(true)
        }}>
        <svg className="opening-orbit" viewBox="0 0 1400 270" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="signal">
                <stop stopColor="#d6ceff" stopOpacity=".1"/><stop offset=".25" stopColor="#d0ddff"/>
                <stop offset=".74" stopColor="#ffe5d2"/><stop offset="1" stopColor="#ffe7cb" stopOpacity=".18"/>
            </linearGradient></defs>
            <path fill="none" pathLength="1" stroke="url(#signal)" strokeWidth="1.5"
                d="M-10 215 180 163 311 181 475 108 570 127 751 83 898 117 1058 78 1185 86 1410 15"/>
            {[[180,163],[311,181],[475,108],[570,127],[751,83],[898,117],[1058,78],[1185,86]].map(([x,y],i)=>
                <circle key={x} cx={x} cy={y} vectorEffect="non-scaling-stroke" r=".4"
                    stroke="white" strokeWidth={i===4 ? 7 : 4.5} fill="white" style={{'--i':i}}/>)}
        </svg>
        <span className="opening-center">
            <AetherMark/>
            <span className="opening-title">Aether <em>AI</em></span>
            <span className="opening-description">Data Analytics Platform</span>
            {user && <span className="opening-welcome">Welcome, <strong>{user.username}</strong></span>}
        </span>
        <span className="opening-skip">Skip <span aria-hidden="true">↓</span></span>
    </button>
}
