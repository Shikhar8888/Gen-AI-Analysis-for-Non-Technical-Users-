/**
 * ============================================================
 * Dashboard — Aether Flow Power BI–Style Analytics
 * ============================================================
 * Premium dark-mode analytics dashboard with:
 *   - Drag & drop panel reordering (react-grid-layout)
 *   - Resizable chart panels with corner handles
 *   - Glassmorphic KPI cards with gradient values
 *   - Quick action cards with hover glow effects
 *   - Chart filter controls bar
 *   - Pinned chart panels with export options
 *   - Confirm modal for destructive actions
 *   - Layout persistence across sessions
 * ============================================================
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Responsive, WidthProvider } from 'react-grid-layout/legacy'
import WorkspaceGallery from '../components/WorkspaceGallery'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { useAuth } from '../hooks/useAuth'
import { useDashboard } from '../hooks/useDashboard'
import { exportExcel, getMyDatasets } from '../api/datasets'
import ChartRenderer from '../components/ChartRenderer'
import InsightDisplay from '../components/InsightDisplay'
import ConfirmModal from '../components/ConfirmModal'

const ResponsiveGridLayout = WidthProvider(Responsive)

// Expand only the copy used for export. The user's saved grid stays untouched.
async function capturePanel(element) {
    const {default:html2canvas} = await import('html2canvas')
    return html2canvas(element,{
        backgroundColor:getComputedStyle(document.body).backgroundColor,
        scale:2,
        onclone:(_doc,copy)=>{
            copy.classList.add('panel-snapshot')
            copy.scrollTop=0
        }
    })
}

// Filter options for chart types
const FILTER_OPTIONS = [
    { value: 'metric', label: 'Metric' },
    { value: 'all',       label: 'All Charts' },
    { value: 'bar',       label: 'Bar' },
    { value: 'line',      label: 'Line' },
    { value: 'pie',       label: 'Pie' },
    { value: 'scatter',   label: 'Scatter' },
    { value: 'histogram', label: 'Histogram' },
    { value: 'heatmap',   label: 'Heatmap' },
    { value: 'table',     label: 'Table' },
]

function RecentDatasets() {
    const [datasets, setDatasets] = useState(null)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        let active = true
        setFailed(false)
        getMyDatasets().then(rows => {
            if (active) setDatasets(rows.slice(0, 5))
        }).catch(() => { if (active) setFailed(true) })
        return () => { active = false }
    }, [attempt])

    return (
        <section className="dataset-library" aria-labelledby="recent-files">
            <header><h2 id="recent-files">Recent datasets</h2><Link to="/history">Query history ↗</Link></header>
            {failed ? <p role="alert">Your datasets couldn’t load. <button onClick={() => setAttempt(n => n + 1)}>Retry</button></p>
                : !datasets ? <p role="status">Loading datasets…</p>
                : !datasets.length ? <p>Upload your first CSV or Excel file to start exploring it.</p>
                : <div className="dataset-table-wrap"><table><thead><tr><th>Dataset</th><th>Rows</th><th>Columns</th></tr></thead>
                    <tbody>{datasets.map(file => <tr key={file.dataset_id}>
                        <td><Link to={'/query?dataset=' + encodeURIComponent(file.dataset_id)}>{file.filename}</Link> · <Link to={'/overview?dataset='+file.dataset_id}>Instant report ↗</Link></td>
                        <td>{file.row_count?.toLocaleString() ?? '—'}</td><td>{file.column_count ?? '—'}</td>
                    </tr>)}</tbody></table></div>}
        </section>
    )
}

function Dashboard() {
    const { user } = useAuth()
    const {
        panels, sync, renamePanel,
        removePanel,
        clearPanels,
        getGridLayout,
        onLayoutChange,
    } = useDashboard()
    const [filterType, setFilterType] = useState('all')
    const [showClearConfirm, setShowClearConfirm] = useState(false)
    const [isDragging, setIsDragging] = useState(false)

    // ── Filtered panels ──────────────────────────────────
    const filteredPanels = useMemo(() => {
        if (filterType === 'all') return panels
        return panels.filter((p) => p.visualization?.chart_type === filterType)
    }, [panels, filterType])

    // ── KPI calculations ─────────────────────────────────
    const kpis = useMemo(() => {
        const totalPanels = panels.length
        const chartTypes = panels.reduce((acc, p) => {
            const type = p.visualization?.chart_type || 'unknown'
            acc[type] = (acc[type] || 0) + 1
            return acc
        }, {})
        const avgDataSize = panels.length > 0
            ? Math.round(panels.reduce((sum, p) => sum + (p.data?.length || 0), 0) / panels.length)
            : 0
        return { totalPanels, chartTypes, avgDataSize }
    }, [panels])

    // ── Grid layout for visible panels ───────────────────
    const currentLayout = useMemo(() => {
        const fullLayout = getGridLayout()
        const visibleIds = new Set(filteredPanels.map((p) => p.id))
        return fullLayout.filter((l) => visibleIds.has(l.i))
    }, [getGridLayout, filteredPanels])

    const dashboardRef = useRef(null)

    // ── Export: PDF ──────────────────────────────────────
    const handleExportPDF = useCallback(async () => {
        const { jsPDF } = await import('jspdf')
        if (!dashboardRef.current) return
        const tiles = [...dashboardRef.current.querySelectorAll('.rgl-panel')]
        tiles.sort((a,b)=>{
            const A=a.getBoundingClientRect(), B=b.getBoundingClientRect()
            return A.top-B.top || A.left-B.left
        })
        let pdf
        for (const tile of tiles) {
            const canvas = await capturePanel(tile)
            const orientation = canvas.width>canvas.height ? 'l' : 'p'
            if (pdf) pdf.addPage('a4',orientation)
            else pdf = new jsPDF({orientation,unit:'mm',format:'a4',compress:true})
            const {pageSize} = pdf.internal
            const scale = Math.min((pageSize.getWidth()-16)/canvas.width,(pageSize.getHeight()-16)/canvas.height)
            const width = canvas.width*scale
            pdf.addImage(canvas, 'PNG', (pageSize.getWidth()-width)/2, 8, width, canvas.height*scale)
            pdf.setFontSize(8)
            pdf.setTextColor(64, 67, 94)
            pdf.text('Aether AI · Data Analytics Platform', pageSize.getWidth()/2, pageSize.getHeight()-3, {align:'center'})
        }
        pdf?.save('dashboard-report.pdf')
    }, [])

    // ── Export: Excel ────────────────────────────────────
    const handleExportExcel = useCallback(async (panel) => {
        if (!panel?.data) return
        const columns = Object.keys(panel.data[0] || {})
        await exportExcel(panel.data, columns, `${panel.query?.slice(0, 30) || 'data'}.xlsx`)
    }, [])

    // ── Export: Image ────────────────────────────────────
    const handleExportImage = useCallback(async (panelId) => {
        const element = document.getElementById(`panel-${panelId}`)
        if (!element) return
        const canvas = await capturePanel(element)
        const link = document.createElement('a')
        link.download = `chart-${panelId}.png`
        link.href = canvas.toDataURL('image/png')
        link.click()
    }, [])

    return (
        <div>
            <header className="dashboard-heading">
                <div><h1 className="page-title">Dashboard</h1>
                    <p className="page-subtitle">{user.username}’s Aether AI workspace</p></div>
                <Link className="workspace-upload" to="/upload">Upload a dataset <span aria-hidden="true">↑</span></Link>
            </header>

            <div className="controls"><Link to="/workspace">Reports &amp; sharing ↗</Link><Link to="/demo">Examples ↗</Link>
                <span role="status">{sync}</span></div>
            <RecentDatasets />

            {/* ── KPI Cards ───────────────────────────────────── */}
            {panels.length > 0 && <div className="grid-4" style={{ animation: 'fadeIn 0.5s ease' }}>
                {[
                    { value: kpis.totalPanels, label: 'Pinned Charts', icon: '📊' },
                    { value: Object.keys(kpis.chartTypes).length, label: 'Chart Types', icon: '📈' },
                    { value: kpis.avgDataSize, label: 'Avg Data Rows', icon: '📋' },
                    { value: Object.entries(kpis.chartTypes).sort((a, b) => b[1] - a[1])[0]?.[0] || '—', label: 'Most Used Type', icon: '⭐' },
                ].map((kpi, i) => (
                    <div key={i} className="card kpi-card" style={{ animation: `fadeIn ${0.3 + i * 0.1}s ease` }}>
                        <div style={{
                            fontSize: '1.2rem',
                            marginBottom: '0.5rem',
                            opacity: 0.7,
                        }}>
                            {kpi.icon}
                        </div>
                        <div className="kpi-value">{kpi.value}</div>
                        <div className="kpi-label">{kpi.label}</div>
                    </div>
                ))}
            </div>}

            {/* ── Filter & Controls Bar ───────────────────────── */}
            {panels.length > 0 && (
                <div className="dashboard-controls" style={{ marginTop: 'var(--space-xl)', animation: 'fadeIn 0.8s ease' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <h3 style={{
                            margin: 0,
                            fontSize: '0.95rem',
                            fontWeight: 700,
                            background: 'var(--gradient-primary)',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                        }}>
                            📊 Pinned Charts
                        </h3>

                        {/* Drag hint */}
                        <span style={{
                            fontSize: '0.7rem',
                            color: 'var(--color-text-muted)',
                            background: 'rgba(124,58,237,0.08)',
                            padding: '3px 10px',
                            borderRadius: '20px',
                            border: '1px solid rgba(124,58,237,0.12)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                        }}>
                            <span style={{ fontSize: '0.8rem' }}>⇔</span> Drag &amp; resize panels
                        </span>

                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {FILTER_OPTIONS.map((f) => (
                                <button
                                    key={f.value}
                                    className={`btn ${filterType === f.value ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setFilterType(f.value)}
                                    style={{
                                        padding: '0.3rem 0.75rem',
                                        fontSize: '0.75rem',
                                        borderRadius: '6px',
                                    }}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                        <button
                            className="btn btn-secondary"
                            onClick={handleExportPDF}
                            disabled={filteredPanels.length === 0}
                            style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem', borderRadius: '6px' }}
                        >
                            📥 Export PDF
                        </button>
                        <button
                            className="btn btn-secondary"
                            onClick={() => setShowClearConfirm(true)}
                            style={{
                                marginLeft: 'auto',
                                padding: '0.3rem 0.75rem',
                                fontSize: '0.75rem',
                                borderRadius: '6px',
                                color: '#EF4444',
                                borderColor: 'rgba(239,68,68,0.2)',
                            }}
                        >
                            🗑 Clear All
                        </button>
                    </div>
                </div>
            )}

            {/* ── Draggable / Resizable Chart Grid ─────────────── */}
            {filteredPanels.length > 0 ? (
                <div
                    ref={dashboardRef}
                    className={`rgl-dashboard${isDragging ? ' rgl-dragging' : ''}`}
                    style={{ marginTop: 'var(--space-lg)' }}
                >
                    <ResponsiveGridLayout
                        className="dashboard-rgl"
                        layouts={{ lg: currentLayout }}
                        breakpoints={{ lg: 960, md: 720, sm: 480, xs: 0 }}
                        cols={{ lg: 12, md: 6, sm: 4, xs: 3 }}
                        rowHeight={100}
                        margin={[16, 16]}
                        containerPadding={[0, 0]}
                        onLayoutChange={onLayoutChange}
                        onDragStart={() => setIsDragging(true)}
                        onDragStop={() => setIsDragging(false)}
                        onResizeStart={() => setIsDragging(true)}
                        onResizeStop={() => setIsDragging(false)}
                        draggableHandle=".panel-drag-handle"
                        draggableCancel="button, a, input"
                        isResizable={true}
                        isDraggable={true}
                        useCSSTransforms={true}
                        compactType="vertical"
                    >
                        {filteredPanels.map((panel, i) => (
                            <div
                                key={panel.id}
                                id={`panel-${panel.id}`}
                                className="card dashboard-panel rgl-panel"
                                style={{ animation: `fadeIn ${0.3 + i * 0.05}s ease` }}
                            >
                                {/* Panel Header — acts as drag handle */}
                                <div className="panel-header panel-drag-handle">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 0 }}>
                                        {/* Drag grip icon */}
                                        <div className="drag-grip" title="Drag to reorder">
                                            <span></span><span></span><span></span>
                                            <span></span><span></span><span></span>
                                        </div>
                                        <div style={{ minWidth: 0 }}>
                                            <h4 className="panel-title">{panel.titleOverride||panel.title||panel.query}</h4>
                                            <button type="button" className="follow" onMouseDown={e=>e.stopPropagation()} onClick={()=>{
                                                const name=window.prompt('Panel title',panel.title||panel.query)
                                                if(name?.trim())renamePanel(panel.id,name.trim().slice(0,140))
                                            }}>Rename</button>
                                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '4px' }}>
                                                <span className="badge badge-success" style={{
                                                    background: 'rgba(124,58,237,0.12)',
                                                    color: 'var(--color-accent)',
                                                    fontSize: '0.65rem',
                                                }}>
                                                    {panel.visualization?.chart_type}
                                                </span>
                                                <span className="panel-meta">
                                                    {panel.data?.length || 0} rows
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        className="btn-icon"
                                        onClick={() => removePanel(panel.id)}
                                        title="Remove from dashboard"
                                    >
                                        ✕
                                    </button>
                                </div>

                                {/* Panel Export Buttons */}
                                <div className="panel-actions" style={{ display: 'flex', gap: '4px', marginBottom: 'var(--space-sm)' }}>
                                    <button
                                        className="btn btn-secondary"
                                        onClick={() => handleExportExcel(panel)}
                                        style={{ padding: '3px 10px', fontSize: '0.65rem', borderRadius: '6px' }}
                                    >
                                        📊 Excel
                                    </button>
                                    <button
                                        className="btn btn-secondary"
                                        onClick={() => handleExportImage(panel.id)}
                                        style={{ padding: '3px 10px', fontSize: '0.65rem', borderRadius: '6px' }}
                                    >
                                        🖼️ Image
                                    </button>
                                </div>

                                {/* Panel Chart — fills remaining space */}
                                <div className="panel-chart-area">
                                    {panel.data && panel.visualization && (
                                        <ChartRenderer data={panel.data} visualization={panel.visualization} />
                                    )}
                                </div>

                                {/* Panel Insights (collapsed) */}
                                {panel.insights && (
                                    <div style={{ marginTop: 'var(--space-sm)' }}>
                                        <InsightDisplay insights={panel.insights} />
                                    </div>
                                )}
                            </div>
                        ))}
                    </ResponsiveGridLayout>
                </div>
            ) : panels.length === 0 ? (
                <section className="dashboard-empty">
                    <h2>Your pinned charts</h2>
                    <p>Ask a question about a dataset, then choose “Add to Dashboard” to keep the chart here.</p>
                    <Link to="/query">Ask a question <span aria-hidden="true">→</span></Link>
                </section>
            ) : (
                <div className="card" style={{
                    marginTop: 'var(--space-lg)',
                    textAlign: 'center',
                    padding: '2.5rem',
                }}>
                    <p style={{ color: 'var(--color-text-muted)' }}>
                        No "{filterType}" charts found. Try a different filter.
                    </p>
                </div>
            )}

            <WorkspaceGallery />
            {/* Confirmation dialog for Clear All */}
            <ConfirmModal
                open={showClearConfirm}
                title="Clear All Charts?"
                message="This will remove all pinned charts from your dashboard. This action cannot be undone."
                confirmLabel="🗑 Clear All"
                onConfirm={() => { clearPanels(); setShowClearConfirm(false) }}
                onCancel={() => setShowClearConfirm(false)}
            />
        </div>
    )
}

export default Dashboard
