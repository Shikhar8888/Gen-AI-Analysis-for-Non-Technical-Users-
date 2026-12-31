import React from 'react'
import { useLocation } from 'react-router-dom'
import { NAV_GROUPS } from './workspaceTools'

const icons = new Map(NAV_GROUPS.flatMap(group => group.items.map(tool => [tool.to, tool.path])))
icons.set('/account', icons.get('/profile'))
icons.set('/profile', 'M3 4h18v16H3z M3 9h18 M3 14h18 M10 9v11')

// Decorative horizon, distinct from the plotted data in the report below.
function Horizon() {
    return <svg className="sky-ridge" viewBox="0 0 580 164" fill="none" aria-hidden="true">
        <defs>
            <linearGradient id="ridge-color">
                <stop stopColor="white" stopOpacity="0"/>
                <stop offset=".36" stopColor="#b6daff"/>
                <stop offset=".76" stopColor="#ffe7cf"/>
                <stop offset="1" stopColor="#ffd8ef" stopOpacity=".12"/>
            </linearGradient>
        </defs>
        {Array.from({length:11}, (_, i) =>
            <path key={i} pathLength="1" stroke="url(#ridge-color)" strokeWidth={i ? .8 : 1.5}
                opacity={i ? .43 - i*.032 : .96} style={{'--strand':i}}
                d={`M0 128 C105 ${150-i*3} 122 ${52+i*10} 214 ${85+i*4} S340 ${120-i*8} 421 ${48+i*6} Q487 ${-12+i*5} 580 ${68+i*4}`}/>)}
        {[[96,38],[214,85],[314,27],[421,48],[526,115]].map(([x,y],i)=>
            <g key={x} transform={`translate(${x} ${y})`}>
                <path className="ridge-star" fill={i%2 ? '#ffede2' : '#cdd7ff'} style={{'--star':i}}
                    d={i%2 ? 'M0 -8 Q1 -1 7 0 Q1 1 0 8 Q-1 1 -7 0 Q-1 -1 0 -8' : 'M0 -3 1 -1 3 0 1 1 0 3 -1 1 -3 0 -1 -1Z'}/>
            </g>)}
    </svg>
}

export default function WorkspaceHeader({section, title, accent, subtitle, children, className = ''}) {
    const {pathname} = useLocation()
    return <header className={`sky-heading ${className}`} data-view={pathname.slice(1)}>
        <Horizon/>
        <div className="sky-copy">
            <div className="sky-section">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
                    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
                    <path d={icons.get(pathname) || icons.get('/demo')}/>
                </svg>
                {section}
            </div>
            <h1 className="page-title">{title}{accent && <> <em>{accent}</em></>}</h1>
            {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {children && <div className="sky-action">{children}</div>}
    </header>
}
