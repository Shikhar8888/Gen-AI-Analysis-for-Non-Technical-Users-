import React, { useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'

const palettes = [
    {id:'midnight',name:'Midnight',theme:'#11143a'},
    {id:'ember',name:'Sunset',theme:'#341331'},
    {id:'tide',name:'Lagoon',theme:'#022733'}
]

export default function PalettePicker({panel}) {
    const [active,setActive] = useState(()=>{
        try {
            return palettes.find(p=>p.id===localStorage.getItem('aether.palette')) || palettes[0]
        } catch {return palettes[0]}
    })
    useLayoutEffect(()=>{
        document.documentElement.dataset.palette=active.id
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content',active.theme)
        try {localStorage.setItem('aether.palette',active.id)} catch { /* Current tab only. */ }
    },[active])
    function choose(tone) {
        panel.current.open=false
        const opener=panel.current.querySelector('summary')
        opener.focus({preventScroll:true})
        if(tone===active) return
        if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setActive(tone)
            return
        }
        const bounds=opener.getBoundingClientRect()
        document.documentElement.style.setProperty('--palette-x',bounds.x+bounds.width/2+'px')
        document.startViewTransition(()=>flushSync(()=>setActive(tone)))
    }
    return <details className="palette-picker" ref={panel}>
        <summary aria-label={'Choose colors, current palette '+active.name} title="Choose colors">
            <i className="paint-chip" aria-hidden="true"/><span>Colors</span>
        </summary>
        <div className="palette-panel" role="group" aria-label="Color palette">
            <h2>Color palette</h2>
            {palettes.map(tone=><button key={tone.id} type="button" data-tone={tone.id}
                aria-pressed={active===tone} onClick={()=>choose(tone)}>
                <i aria-hidden="true"/>{tone.name}
                {active===tone && <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
                    <path d="m3 9 4 4 8-9" stroke="currentColor" strokeWidth="2" fill="none"/>
                </svg>}
            </button>)}
        </div>
    </details>
}
