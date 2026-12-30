import React, { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { Gallery } from '../components/Explorer'
import WorkspaceGallery from '../components/WorkspaceGallery'
import { signInOptions } from '../api/auth'
import { sampleReport } from '../api/samples'
import '../styles/homeNeutral.css'

const number = new Intl.NumberFormat('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' })
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })

function RevenuePreview() {
    const [rows, setRows] = useState(null)
    const [selected, setSelected] = useState(null)

    useEffect(() => {
        let active = true
        sampleReport(0).then(report => {
            const sales = report.cards.find(card => card.visualization.chart_type === 'line')
            if (active) setRows(sales.data.map(({ group, value }) => ({
                group, value, month: monthName.format(new Date(group + '-01T00:00:00Z'))
            })))
        }).catch(() => { if (active) setRows([]) })
        return () => { active = false }
    }, [])

    if (!rows?.length) return <div className="home-preview home-preview-status" role="status">
        {rows ? <p>Sample data unavailable. <Link to="/demo">Retry in the sample report</Link></p>
            : 'Loading the sample report…'}
    </div>

    const year = rows[0].group.slice(0, 4)
    const total = rows.reduce((sum, row) => sum + row.value, 0)
    const peak = rows.reduce((best, row) => row.value > best.value ? row : best)
    const ceiling = Math.max(10000, Math.ceil(peak.value / 10000) * 10000)

    return <figure className="home-preview">
        <figcaption>
            <span>Revenue by month</span>
            <small>Sales sample · {year}</small>
        </figcaption>
        <div className="home-revenue" aria-live="polite" aria-atomic="true">
            <strong>{number.format(selected?.value ?? total)}</strong>
            <span>{selected ? selected.month : 'Full year'}</span>
        </div>
        <div className="home-plot" role="group" aria-label="Select a month to view revenue">
            <div className="home-scale" aria-hidden="true">
                {[ceiling, ceiling / 2, 0].map(tick => <span key={tick}>{compact.format(tick)}</span>)}
            </div>
            <div className="home-months">
                {rows.map(row => <button key={row.group} type="button"
                    aria-label={row.month + ' revenue ' + number.format(row.value)}
                    title={row.month + ' · ' + number.format(row.value)}
                    aria-pressed={selected === row}
                    onClick={() => setSelected(selected === row ? null : row)}>
                    <span style={{height: (100 * row.value / ceiling) + '%'}}/>
                    <small>{row.month.slice(0, 3)}</small>
                </button>)}
            </div>
        </div>
        <div className="home-insight">
            {selected ? <>
                <span>{(100 * selected.value / total).toFixed(1)}% of annual revenue</span>
                <button type="button" onClick={() => setSelected(null)}>Full year</button>
            </> : <span>Revenue peaked in {peak.month} at <strong>{number.format(peak.value)}</strong>.</span>}
        </div>
    </figure>
}

function Introduction({ loading }) {
    const navigate = useNavigate()
    const [dragging, setDragging] = useState(false)
    function openFile(event) {
        event.preventDefault()
        setDragging(false)
        const file = event.dataTransfer.files[0]
        if (!file) return
        window.pendingSpreadsheet = file
        navigate('/upload')
    }
    return <header className="home-intro" id="top" data-dragging={dragging}
        onDragOver={event => {
            event.preventDefault()
            if (event.dataTransfer.types.includes('Files')) setDragging(true)
        }}
        onDragLeave={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={openFile}>
        <div className="home-copy">
            <h1>Ask questions about your data.</h1>
            <p>Upload a CSV or Excel file and ask Aether AI in plain English. Compare results, build charts, and forecast trends.</p>
            <div className="home-actions">
                <Link to="/upload">
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 16V3m-5 5 5-5 5 5 M4 15v5h16v-5"/>
                    </svg>
                    Upload a dataset
                </Link>
                <Link to="/demo">Try a sample</Link>
            </div>
            <small role="status">{loading ? 'Opening your Aether AI workspace…'
                : dragging ? 'Drop your spreadsheet here to continue.' : 'Explore the sample report without signing in.'}</small>
        </div>
        <RevenuePreview/>
    </header>
}

export default function StoreHome() {
    const { user, loading } = useAuth()
    useEffect(() => {
        if (import.meta.env.VITE_API_URL && !loading && !user) signInOptions().catch(() => {})
    }, [loading, user])
    if (user) return <Navigate to="/dashboard" replace />
    return <>
        <Introduction loading={loading}/>
        <Gallery/>
        <WorkspaceGallery/>
        <footer className="home-footer">
            <span>Aether AI · Data Analytics Platform</span>
            <a href="#top">Back to top</a>
        </footer>
    </>
}
