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
        {user&&<button className="jump" onClick={()=>dialog.current.showModal()}>Navigate <kbd>Ctrl K</kbd></button>}
        <dialog ref={dialog} className="command" aria-label="Navigate workspace">
            <div className="controls"><input autoFocus aria-label="Find a tool" placeholder="Find a tool…" value={search} onChange={e=>setSearch(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter')dialog.current.querySelector('a')?.click()}}/>
                <button onClick={()=>dialog.current.close()}>Close</button></div>
            {items.map(item=><Link to={item.to} key={item.to}>{item.label} ↗</Link>)}
            {!items.length&&<p>No matching tools</p>}
        </dialog>
    </>
}
