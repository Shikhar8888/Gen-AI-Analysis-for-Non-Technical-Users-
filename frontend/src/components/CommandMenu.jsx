import React,{useEffect,useState,useRef} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {NAV_GROUPS} from './workspaceTools'
import {useAuth} from '../hooks/useAuth'

export default function CommandMenu(){
    const dialog=useRef(null)
    const [search,setSearch]=useState('')
    const {user}=useAuth()
    const location=useLocation()
    const items=NAV_GROUPS.flatMap(g=>g.items).filter(i=>i.label.toLowerCase().includes(search.toLowerCase()))
    useEffect(()=>{dialog.current?.close(); setSearch('')},[location])
    useEffect(()=>{
        function keys(e){
            if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){
                e.preventDefault()
                dialog.current.open?dialog.current.close():dialog.current.showModal()
            }
        }
        window.addEventListener('keydown',keys)
        return ()=>window.removeEventListener('keydown',keys)
    },[])
    return <>
        {user&&<button className="jump" aria-label="Find a tool" aria-keyshortcuts="Control+K Meta+K"
            title="Find a tool (Ctrl K)" onClick={()=>dialog.current.showModal()}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
            </svg>
            <span>Find a tool</span><kbd>Ctrl K</kbd>
        </button>}
        <dialog ref={dialog} className="command" aria-label="Navigate workspace">
            <div className="controls"><input autoFocus aria-label="Find a tool" placeholder="Find a tool…" value={search} onChange={e=>setSearch(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter')dialog.current.querySelector('a')?.click()}}/>
                <button onClick={()=>dialog.current.close()}>Close</button></div>
            {items.map(item=><Link to={item.to} key={item.to}>{item.label} ↗</Link>)}
            {!items.length&&<p>No matching tools</p>}
        </dialog>
    </>
}
