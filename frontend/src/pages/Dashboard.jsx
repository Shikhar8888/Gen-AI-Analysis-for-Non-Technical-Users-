import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Responsive, WidthProvider } from 'react-grid-layout/legacy'
import WorkspaceGallery from '../components/WorkspaceGallery'
import WorkspaceHeader from '../components/WorkspaceHeader'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { useAuth } from '../hooks/useAuth'
import { useDashboard } from '../hooks/useDashboard'
import { exportExcel, getMyDatasets } from '../api/datasets'
import ChartRenderer from '../components/ChartRenderer'
import { reportRows } from '../components/ReportBuilder'
import InsightDisplay from '../components/InsightDisplay'
import ConfirmModal from '../components/ConfirmModal'
import '../styles/dashboardSky.css'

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

function Icon({ path }) {
    return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>
}

function FileDrop() {
    const navigate = useNavigate()
    const input = useRef(null)
    const [dragging, setDragging] = useState(false)
    const [error, setError] = useState('')

    const selectFile = file => {
        if (!file) return
        if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
            setError('Choose a CSV or Excel file.')
            return
        }
        // The upload page still shows the file for confirmation before sending it.
        window.pendingSpreadsheet = file
        navigate('/upload')
    }

    return <>
        <input ref={input} hidden type="file" accept=".csv,.xlsx,.xls"
            onChange={event => selectFile(event.target.files[0])}/>
        <button type="button" className="sky-drop" data-dragging={dragging}
            onClick={() => input.current.click()}
            onDragOver={event => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
                event.preventDefault()
                setDragging(false)
                selectFile(event.dataTransfer.files[0])
            }}>
            <span className="sky-papers" aria-hidden="true">
                <span><Icon path="M3 4h18v16H3z M4 9h16 M4 14h16 M10 9v10"/></span>
            </span>
            <strong>{dragging ? 'Drop to preview your file' : 'Drop your first spreadsheet here'}</strong>
            <span><u>Browse files</u> · CSV or Excel</span>
        </button>
        {error && <p role="alert">{error}</p>}
    </>
}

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
                : !datasets.length ? <FileDrop />
                : <div className="dataset-table-wrap"><table><thead><tr><th>Dataset</th><th>Rows</th><th>Columns</th></tr></thead>
                    <tbody>{datasets.map(file => <tr key={file.dataset_id}>
                        <td><Link className="sky-file" to={'/query?dataset=' + encodeURIComponent(file.dataset_id)}>
                            <Icon path="M3 4h18v16H3z M4 9h16 M4 14h16 M10 9v10"/>{file.filename}
                        </Link><Link to={'/overview?dataset='+encodeURIComponent(file.dataset_id)}>Instant report ↗</Link></td>
                        <td>{file.row_count?.toLocaleString() ?? '—'}</td><td>{file.column_count ?? '—'}</td>
                    </tr>)}</tbody></table></div>}
        </section>
    )
}

// Illustration only. The chart breakdown below uses the user's actual pins.
function EmptyPins() {
    return <section className="dashboard-empty" aria-labelledby="empty-pins">
        <h2 id="empty-pins">Your pinned charts</h2>
        <p>Choose “Add to Dashboard” on a chart to keep it here.</p>
        <Link to="/query">Ask a question <span aria-hidden="true">→</span></Link>
        <svg className="sky-trace" aria-hidden="true" viewBox="0 0 450 132" preserveAspectRatio="none">
            <defs>
                <linearGradient id="pin-stroke">
                    <stop stopColor="#7469fa"/><stop offset=".62" stopColor="#b2a8ff"/><stop offset="1" stopColor="#ffb795"/>
                </linearGradient>
                <linearGradient id="pin-fill" x2="0" y2="1">
                    <stop stopColor="#967dfa" stopOpacity=".42"/><stop offset="1" stopColor="#967dfa" stopOpacity="0"/>
                </linearGradient>
            </defs>
            <path d="M0 113 Q22 102 42 103 T94 97 L160 74 L198 89 L245 58 L270 68 L326 32 L364 52 L417 22 L450 14 V132 H0Z" fill="url(#pin-fill)" />
            <path className="sky-ink" d="M0 113 Q22 102 42 103 T94 97 L160 74 L198 89 L245 58 L270 68 L326 32 L364 52 L417 22 L450 14"
                fill="none" stroke="url(#pin-stroke)" strokeWidth="3" vectorEffect="non-scaling-stroke" pathLength="1"/>
        </svg>
        <span className="sky-pin" aria-hidden="true"><Icon path="M7 3h10M8 3l1 7-4 4v1h14v-1l-4-4 1-7M12 16v6"/></span>
    </section>
}

const chartTones = ['#8376fa', '#14b5a2', '#fa916e', '#629df9', '#d382d0', '#dda23b', '#6674ca', '#65b3ca', '#ac7ded', '#77b37c', '#db7994']
const panelType = panel => panel.visualization?.chart_type || 'other'

function PinSummary({ panels, filter, onFilter }) {
    const grouped = new Map()
    let rows = 0
    for (const panel of panels) {
        const type = panelType(panel)
        grouped.set(type, (grouped.get(type) || 0) + 1)
        rows += reportRows(panel).count
    }
    let offset = 0
    const slices = [...grouped].sort((a, b) => b[1] - a[1]).map(([type, count], index) => {
        const start = offset
        const size = count / panels.length * 100
        offset += size
        return { type, count, start, size, color: chartTones[index % chartTones.length] }
    })
    return <section className="sky-summary" aria-labelledby="pin-mix">
        <header>
            <h2 id="pin-mix">Chart breakdown</h2>
            <button type="button" aria-pressed={filter === 'all'} onClick={() => onFilter('all')}>All Charts</button>
        </header>
        <div className="sky-breakdown">
            <div className="sky-donut">
                <svg viewBox="0 0 110 110" aria-hidden="true">
                    {slices.map(({ type, start, size, color }) =>
                        <circle key={type} cx="55" cy="55" r="46" pathLength="100" stroke={color}
                            strokeWidth="12" fill="none" opacity={filter === 'all' || filter === type ? 1 : .23}
                            strokeDasharray={size + ' ' + (100 - size)} strokeDashoffset={-start} />)}
                </svg>
                <strong>{panels.length}</strong>
                <span>Pinned</span>
            </div>
            <div className="sky-legend" role="group" aria-label="Filter pinned charts by type">
                {slices.map(({ type, count, color }) =>
                    <button key={type} type="button" aria-pressed={filter === type}
                        onClick={() => onFilter(filter === type ? 'all' : type)}>
                        <i style={{ backgroundColor: color }}/>{type}<span>{count}</span>
                    </button>)}
            </div>
        </div>
        <dl>
            <div><dt>Chart types</dt><dd>{slices.length}</dd></div>
            <div><dt>Avg. rows</dt><dd>{Math.round(rows / panels.length).toLocaleString()}</dd></div>
            <div><dt>Most used</dt><dd>{slices[1]?.count === slices[0].count ? 'Tie' : slices[0].type}</dd></div>
        </dl>
    </section>
}

function Dashboard() {
    const { user } = useAuth()
    const {
        panels, sync, renamePanel, layouts,
        removePanel,
        clearPanels,
        getGridLayout,
        onLayoutChange,
    } = useDashboard()
    const [filterType, setFilterType] = useState('all')
    const [showClearConfirm, setShowClearConfirm] = useState(false)
    const [isDragging, setIsDragging] = useState(false)

    // Removing the final chart of a selected type returns to the full board.
    const activeFilter = panels.some(panel => panelType(panel) === filterType) ? filterType : 'all'
    const filteredPanels = useMemo(() =>
        activeFilter === 'all' ? panels : panels.filter(panel => panelType(panel) === activeFilter),
    [panels, activeFilter])

    // ── Grid layout for visible panels ───────────────────
    const currentLayout = useMemo(() => {
        const fullLayout = getGridLayout()
        const visibleIds = new Set(filteredPanels.map((p) => p.id))
        return fullLayout.filter((l) => visibleIds.has(l.i))
    }, [getGridLayout, filteredPanels])

    // The grid only reports visible panels. Keep hidden positions when filtering.
    const saveLayout = useCallback((layout, visibleLayouts) => {
        if (activeFilter === 'all') return onLayoutChange(layout, visibleLayouts)
        const next = { ...layouts }
        const hidden = new Set(panels.filter(panel => panelType(panel) !== activeFilter).map(panel => panel.id))
        for (const [size, items] of Object.entries(visibleLayouts)) {
            const saved = layouts[size] || []
            next[size] = [...items.filter(item => !hidden.has(item.i)), ...saved.filter(item => hidden.has(item.i))]
        }
        onLayoutChange(layout, next)
    }, [activeFilter, layouts, onLayoutChange, panels])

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
        const { rows, previewOnly } = reportRows(panel)
        const columns = Object.keys(rows[0] || {})
        const name = panel.query?.slice(0, 30).replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'data'
        await exportExcel(rows, columns, name + (previewOnly ? '-preview.xlsx' : '.xlsx'))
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
        <div className="sky-dashboard">
            <WorkspaceHeader section="Workspace" title="Dashboard" subtitle={`${user.username}’s Aether AI workspace`} className="dashboard-heading">
                <Link className="workspace-upload" to="/upload">Upload a dataset</Link>
            </WorkspaceHeader>

            <div className="controls sky-actions">
                <Link to="/workspace"><Icon path="M4 3h16v18H4z M7 8h10 M7 12h10 M7 16h5"/>Reports &amp; sharing</Link>
                <Link to="/demo"><Icon path="M3 4h18v16H3z M3 10h18 M10 10v10"/>Examples</Link>
                <span role="status" data-synced={sync === 'Cloud synced'}>{sync}</span>
            </div>
            <div className="sky-overview">
                <RecentDatasets />
                {panels.length > 0
                    ? <PinSummary panels={panels} filter={activeFilter} onFilter={setFilterType}/>
                    : <EmptyPins/>}
            </div>

            {panels.length > 0 && (
                <div className="dashboard-controls">
                    <div>
                        <h2>Pinned charts</h2>
                        <span>{activeFilter === 'all' ? 'Drag panels to move them or resize from a corner.'
                            : `Showing ${filteredPanels.length} of ${panels.length} · ${activeFilter}`}</span>
                    </div>
                    {activeFilter !== 'all' && <button className="btn btn-secondary" onClick={() => setFilterType('all')}>Show all</button>}
                    <button className="btn btn-secondary" onClick={handleExportPDF} disabled={!filteredPanels.length}>
                        <Icon path="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>Export PDF
                    </button>
                    <button className="btn btn-secondary sky-clear" onClick={() => setShowClearConfirm(true)}>Clear all</button>
                </div>
            )}

            {/* ── Draggable / Resizable Chart Grid ─────────────── */}
            {filteredPanels.length > 0 && (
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
                        onLayoutChange={saveLayout}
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
                        {filteredPanels.map(panel => {
                            const { rows, count, previewOnly } = reportRows(panel)
                            return <div
                                key={panel.id}
                                id={`panel-${panel.id}`}
                                className="card dashboard-panel rgl-panel"
                            >
                                {/* Panel Header — acts as drag handle */}
                                <div className="panel-header panel-drag-handle">
                                    <div className="sky-panel-name">
                                        <div className="drag-grip" title="Drag to reorder">
                                            <span></span><span></span><span></span>
                                            <span></span><span></span><span></span>
                                        </div>
                                        <div>
                                            <h4 className="panel-title">{panel.titleOverride||panel.title||panel.query}</h4>
                                            <div className="panel-meta">
                                                <span>{panelType(panel)}</span>
                                                {count.toLocaleString()} {count === 1 ? 'row' : 'rows'}
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        className="btn-icon"
                                        onClick={() => removePanel(panel.id)}
                                        title="Remove from dashboard"
                                        aria-label="Remove from dashboard"
                                    >
                                        ✕
                                    </button>
                                </div>

                                {/* Panel Export Buttons */}
                                <div className="panel-actions">
                                    <button type="button" className="btn btn-secondary" onClick={() => {
                                        const name = window.prompt('Panel title', panel.title || panel.query)
                                        if (name?.trim()) renamePanel(panel.id, name.trim().slice(0, 140))
                                    }}>Rename</button>
                                    <button className="btn btn-secondary" onClick={() => handleExportExcel(panel)}>
                                        Excel{previewOnly ? ' · first ' + rows.length + ' rows' : ''}
                                    </button>
                                    <button className="btn btn-secondary" onClick={() => handleExportImage(panel.id)}>Image</button>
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
                        })}
                    </ResponsiveGridLayout>
                </div>
            )}

            <WorkspaceGallery />
            {/* Confirmation dialog for Clear All */}
            <ConfirmModal
                open={showClearConfirm}
                title="Clear All Charts?"
                message="This will remove all pinned charts from your dashboard. This action cannot be undone."
                confirmLabel="Clear all"
                onConfirm={() => { clearPanels(); setShowClearConfirm(false) }}
                onCancel={() => setShowClearConfirm(false)}
            />
        </div>
    )
}

export default Dashboard
