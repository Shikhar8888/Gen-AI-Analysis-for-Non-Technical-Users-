import React from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {Gallery} from '../components/Explorer'
import {useNavigate} from 'react-router-dom'
import WorkspaceGallery from '../components/WorkspaceGallery'
import {signInOptions} from '../api/auth'

export default function StoreHome() {
    const navigate=useNavigate()
    const { user, loading } = useAuth()
    React.useEffect(() => {
        if (import.meta.env.VITE_API_URL && !loading && !user) signInOptions().catch(()=>{})
    }, [loading, user])
    if (user) return <Navigate to="/dashboard" replace />
    return <>
        {loading && <p role="status">Connecting to your workspace… You can explore a sample while you wait.</p>}
        <header className="edition-hero" onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            if(e.dataTransfer.files[0]){
                window.pendingSpreadsheet=e.dataTransfer.files[0]
                navigate('/upload')
            }
        }}>
            <div className="hero-cross" aria-hidden="true">✳</div>
            <div className="edition-copy">
                <h1>Ask your<br />data.<br /><em>See the story.</em></h1>
                <p>Drop a spreadsheet here. Get a dashboard, ask Gemini and share your findings.</p>
                <div className="edition-actions">
                    <Link to="/upload">Upload a dataset <span aria-hidden="true">↗</span></Link>
                    <Link to="/demo">Try a sample ↗</Link>
                </div>
            </div>
            <div className="pie-pal" aria-hidden="true"><div className="pal-disk"><b /><i /><i /></div><div className="pal-foot left" /><div className="pal-foot right" /></div>
        </header>
        <Gallery /><WorkspaceGallery />
    </>
}
