/**
 * ============================================================
 * Query Page — Natural language data analysis
 * ============================================================
 * Features:
 *   1. queryKey counter forces ChartRenderer full remount
 *   2. All state cleared before each new query
 *   3. Voice input via Web Speech API
 *   4. Graph type selector dropdown
 *   5. "Add to Dashboard" with navigation link
 *   6. Loading spinner during processing
 * ============================================================
 */

import React, { useState, useCallback, useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { askQuery } from '../api/queries'
import { exportExcel, getMyDatasets, getSchema } from '../api/datasets'
import { synthesizeSpeech } from '../api/voice'
import ChartRenderer from '../components/ChartRenderer'
import ResultValues from '../components/ResultValues'
import InsightDisplay from '../components/InsightDisplay'
import {Calculation, Schedule} from '../components/Calculation'
import VoiceRecorder from '../components/VoiceRecorder'
import SaveQueryModal from '../components/SaveQueryModal'
import ReportBuilder from '../components/ReportBuilder'
import { useDashboard } from '../hooks/useDashboard'
import { getSavedQueries, deleteSavedQuery } from '../api/savedQueries'

// Available chart type options for the dropdown
const CHART_OPTIONS = [
    { value: 'auto',      label: 'Automatic · best fit' },
    { value: 'bar',       label: '📊 Bar Chart' },
    { value: 'line',      label: '📈 Line Chart' },
    { value: 'pie',       label: '🥧 Pie Chart' },
    { value: 'scatter',   label: '🔵 Scatter Plot' },
    { value: 'histogram', label: '📉 Histogram' },
    { value: 'heatmap',   label: '🌡️ Heatmap' },
    { value: 'map', label: 'Country map' },
    { value: 'box', label: 'Box plot' },
    { value: 'bullet', label: 'Actual vs target' },
    { value: 'table',     label: '📋 Data Table' },
]

function Query() {
    // ── State ────────────────────────────────────────────
    const [datasetId, setDatasetId]   = useState('')
    const [query, setQuery]           = useState('')
    const [graphType, setGraphType]   = useState('auto')
    const [loading, setLoading]       = useState(false)
    const [result, setResult]         = useState(null)
    const [error, setError]           = useState('')
    const [addedToDashboard, setAddedToDashboard] = useState(false)
    const [queryKey, setQueryKey]     = useState(0)

    // Conversational memory
    const [sessionId] = useState(() => `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    const [conversationHistory, setConversationHistory] = useState([])

    // Anomaly detection thresholds
    const [zThreshold, setZThreshold]       = useState(3.0)
    const [iqrMultiplier, setIqrMultiplier] = useState(1.5)
    const [showThresholds, setShowThresholds] = useState(false)

    // Dataset list from DB
    const [myDatasets, setMyDatasets] = useState([])
    const [searchParams, setSearchParams] = useSearchParams()
    const resultAnchor = useRef(null)
    useEffect(() => {
        if (result || error) {
            resultAnchor.current?.focus({ preventScroll: true })
            resultAnchor.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
        }
    }, [result, error])
    useEffect(() => {
        let active = true
        getMyDatasets().then(rows => {
            if (!active) return
            setMyDatasets(rows)
            const available = rows.filter(row => row.in_memory)
            if (!searchParams.has('dataset') && available.length === 1) setDatasetId(available[0].dataset_id)
        }).catch(() => { if (active) setError('Could not load your datasets. Refresh the page to retry.') })
        // Gap 10: Pre-select dataset from URL params (e.g. /query?dataset=3)
        const urlDataset = searchParams.get('dataset')
        if (urlDataset) setDatasetId(urlDataset)
        // Support re-run from History page
        const rerunQuery = searchParams.get('rerun')
        if (rerunQuery) setQuery(rerunQuery)
        return () => { active = false }
    }, [searchParams])

    // Data preview state
    const [previewData, setPreviewData] = useState(null)
    const [previewLoading, setPreviewLoading] = useState(false)

    const measure = previewData?.columns?.find(col => col.semantic_type === 'numeric')?.name
    const category = previewData?.columns?.find(col => col.semantic_type === 'categorical')?.name
    const starterQuestion = measure && category ? `What is the average ${measure} by ${category}?`
        : measure ? `What is the median ${measure}?` : 'How many rows are there?'

    // Load schema preview when dataset changes
    useEffect(() => {
        setResult(null)
        setError('')
        setConversationHistory([])
        if (!datasetId.trim()) { setPreviewData(null); setPreviewLoading(false); return }
        let active = true
        setPreviewData(null)
        setPreviewLoading(true)
        getSchema(datasetId)
            .then((schema) => { if (active) setPreviewData(schema) })
            .catch(() => { if (active) setPreviewData(null) })
            .finally(() => { if (active) setPreviewLoading(false) })
        return () => { active = false }
    }, [datasetId])



    // TTS state
    const [ttsLoading, setTtsLoading] = useState(false)
    const [ttsAudio,   setTtsAudio]   = useState(null)   // HTMLAudioElement

    const { addPanel } = useDashboard()

    // Saved queries
    const [savedQueries, setSavedQueries] = useState([])
    const [showSaveModal, setShowSaveModal] = useState(false)
    const [showReportModal, setShowReportModal] = useState(false)

    useEffect(() => {
        getSavedQueries().then(setSavedQueries).catch(() => {})
    }, [])

    // ── Submit handler ───────────────────────────────────
    const handleSubmit = useCallback(async (e) => {
        e?.preventDefault()
        if (!datasetId.trim() || !query.trim()) return

        setResult(null)
        setError('')
        setAddedToDashboard(false)
        setLoading(true)

        try {
            const data = await askQuery(datasetId, query, graphType, sessionId, {
                z_threshold:    zThreshold,
                iqr_multiplier: iqrMultiplier,
            })

            if (data.success) {
                setResult(data)
                setQueryKey((prev) => prev + 1)
                setConversationHistory((prev) => [...prev, {
                    query:       query,
                    code:        data.generated_code,
                    explanation: data.explanation,
                    timestamp:   new Date().toLocaleTimeString(),
                }])
            } else {
                setError(data.errors?.join(', ') || 'Query failed validation')
            }
        } catch (err) {
            setError(err.response?.data?.detail || 'Failed to process query')
        } finally {
            setLoading(false)
        }
    }, [datasetId, query, graphType, sessionId, zThreshold, iqrMultiplier])

    // ── Voice transcript callback ────────────────────────
    const handleTranscript = useCallback((transcript) => {
        setQuery(transcript)
    }, [])

    // ── Suggestion click — auto-fill & run ───────────────
    const handleSuggestionClick = useCallback((suggestion) => {
        setQuery(suggestion)
        setResult(null)
        setError('')
        setAddedToDashboard(false)
        setLoading(true)
        askQuery(datasetId, suggestion, graphType, sessionId, {
            z_threshold:    zThreshold,
            iqr_multiplier: iqrMultiplier,
        })
            .then((data) => {
                if (data.success) {
                    setResult(data)
                    setQueryKey((prev) => prev + 1)
                    setConversationHistory((prev) => [...prev, {
                        query: suggestion,
                        code: data.generated_code,
                        explanation: data.explanation,
                        timestamp: new Date().toLocaleTimeString(),
                    }])
                } else {
                    setError(data.errors?.join(', ') || 'Query failed')
                }
            })
            .catch((err) => setError(err.response?.data?.detail || 'Failed'))
            .finally(() => setLoading(false))
    }, [datasetId, graphType, sessionId, zThreshold, iqrMultiplier])



    // ── Add to Dashboard ─────────────────────────────────
    const handleAddToDashboard = useCallback(() => {
        if (!result) return
        addPanel({
            source: datasetId,
            query: result.query,
            data: result.result?.data,
            visualization: result.visualization,
            insights: result.insights,
            generatedCode: result.generated_code,
        })
        setAddedToDashboard(true)
    }, [result, addPanel, datasetId])

    // ── Export handlers for query results ────────────────
    const plotRows = result?.visualization?.plot_data
    const fullTimeline = plotRows && plotRows.length === result.result.row_count && plotRows.length > result.result.data.length
    const exportRows = fullTimeline ? plotRows : result?.result?.data
    const previewOnly = result?.result?.row_count > exportRows?.length
    const handleExportExcel = useCallback(async () => {
        if (!exportRows) return
        const columns = result.result.columns || Object.keys(exportRows[0] || {})
        await exportExcel(exportRows, columns, previewOnly ? 'query-preview.xlsx' : 'query-result.xlsx')
    }, [result, exportRows, previewOnly])

    const handleExportImage = useCallback(async () => {
        const html2canvas = (await import('html2canvas')).default
        const el = document.getElementById('query-result-section')
        if (!el) return
        const canvas = await html2canvas(el, { backgroundColor: '#0f0f1a', scale: 2 })
        const link = document.createElement('a')
        link.download = 'query-result.png'
        link.href = canvas.toDataURL('image/png')
        link.click()
    }, [])

    // ── Read Aloud (TTS) ─────────────────────────────────
    const handleReadAloud = useCallback(async () => {
        if (!result) return

        // If already playing, stop and return early
        if (ttsAudio) {
            ttsAudio.pause()
            ttsAudio.currentTime = 0
            ttsAudio.onended = null
            setTtsAudio(null)
            return
        }

        // Build text from narration + top insight
        const text = [
            result.narration,
            ...(result.insights?.highlights?.filter(item => item !== result.narration).slice(0, 2) || []),
        ].filter(Boolean).join('. ')
        if (!text) return

        setTtsLoading(true)
        try {
            const data = await synthesizeSpeech(text)
            if (data.audio_b64) {
                const audio = new Audio(`data:audio/mp3;base64,${data.audio_b64}`)
                audio.onended = () => setTtsAudio(null)
                setTtsAudio(audio)
                audio.play()
            }
        } catch (e) {
            console.error('TTS failed:', e)
        } finally {
            setTtsLoading(false)
        }
    }, [result, ttsAudio])

    // ── Render ───────────────────────────────────────────
    return (
        <>
        <div className="analysis-workbench">
            <header className="analysis-intro"><h1 className="page-title">Ask your data.</h1>
                <p>Choose a file. Ask a question. See the answer.</p></header>

            {/* Dataset Picker + Chart Type */}
            <div className="grid-2" style={{ marginBottom: 'var(--space-md)' }}>
                <div className="input-group">
                    <label htmlFor="dataset-picker">Dataset</label>
                    {myDatasets.length > 0 ? (
                        <>
                            <select
                                id="dataset-picker" disabled={loading}
                                className="input-field"
                                value={datasetId}
                                onChange={e => {
                                    setDatasetId(e.target.value)
                                    const params = new URLSearchParams(searchParams)
                                    params.set('dataset', e.target.value)
                                    setSearchParams(params, { replace: true })
                                }}
                            >
                                <option value="">— Select a dataset —</option>
                                {myDatasets.map((d) => (
                                    <option key={d.dataset_id} value={d.dataset_id}
                                        disabled={!d.in_memory}
                                    >
                                        {d.filename}
                                        {d.row_count ? ` (${d.row_count.toLocaleString()} rows)` : ''}
                                        {!d.in_memory ? ' [re-upload needed]' : ''}
                                    </option>
                                ))}
                            </select>
                        </>
                    ) : (
                        <Link to="/upload" className="dataset-start">Upload a dataset to ask your first question →</Link>
                    )}
                </div>
                <div className="input-group">
                    <label htmlFor="chart-type">Chart type</label>
                    <select
                        className="input-field"
                        id="chart-type" value={graphType}
                        onChange={(e) => setGraphType(e.target.value)}
                    >
                        {CHART_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Query Input + Voice + Submit */}
            <form className="question-composer" onSubmit={handleSubmit}>
                <label htmlFor="analysis-question">Your question</label>
                <div className="query-input-container">
                    <input
                        className="input-field"
                        id="analysis-question" type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="e.g., Show average sales by region"
                        disabled={loading}
                    />
                    <VoiceRecorder onTranscript={handleTranscript} />
                    <button className="btn btn-primary" type="submit" disabled={loading || !datasetId || !query.trim()}>
                        {loading ? '⏳ Analysing...' : 'Run query ↗'}
                    </button>
                </div>
                {datasetId && previewData && <button type="button" className="question-example" disabled={loading}
                    onClick={() => { setQuery(starterQuestion); document.getElementById('analysis-question')?.focus() }}>
                    Try “{starterQuestion}”</button>}
                <label className="speech">Voice language <select defaultValue={localStorage.getItem('speech')||'en-IN'} onChange={e=>localStorage.setItem('speech',e.target.value)}>
                    <option value="en-IN">English (India)</option><option value="hi-IN">हिन्दी</option><option value="en-US">English (US)</option>
                </select> Type in English, Hindi or Hinglish.</label>
                <p className="analysis-disclosure">When Gemini is enabled, it receives your question, column names and types, and recent questions and calculation details for this dataset.</p>
            </form>

            {/* Loading Spinner */}
            {loading && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
                    <div className="spinner" />
                    <span style={{ marginLeft: '1rem', color: 'var(--color-text-muted)' }}>
                        Processing your query...
                    </span>
                </div>
            )}

            {/* Error */}
            {error && <div ref={resultAnchor} tabIndex={-1} role="alert" className="alert alert-error" style={{ marginTop: 'var(--space-md)' }}>{error}</div>}

            {/* Results */}
            {result && (
                <div id="query-result-section" ref={resultAnchor} tabIndex={-1} aria-label="Query result" className="result-section" style={{ marginTop: 'var(--space-lg)' }}>
                    <header className="answer-heading"><span aria-hidden="true">↳</span><h2>{result.query || query}</h2></header>
                    {/* Chart — key forces full remount on each new query */}
                    {result.result?.data && result.visualization && (
                        <ChartRenderer
                            key={`chart-${queryKey}`}
                            data={result.result.data}
                            visualization={result.visualization}
                            anomalies={result.anomalies}
                        />
                    )}

                    <Calculation audit={result.calculation} />
                    <Schedule key={queryKey} dataset={datasetId} question={result.query}/>
                    <ResultValues key={queryKey} data={result.result?.data} visualization={result.visualization} />

                    {/* Generated Code Card */}
                    <div className="card" style={{ marginBottom: 'var(--space-lg)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <h3 style={{ color: 'var(--color-accent)', marginBottom: 'var(--space-sm)' }}>
                                {result.analysis_provider === 'gemini' ? 'Gemini analysis' : 'Built-in analysis'}
                            </h3>
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <button
                                    className={`btn ${addedToDashboard ? 'btn-secondary' : 'btn-primary'}`}
                                    onClick={handleAddToDashboard}
                                    disabled={addedToDashboard}
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    {addedToDashboard ? '✓ Pinned' : '📌 Add to Dashboard'}
                                </button>
                                <button
                                    className="btn btn-secondary"
                                    onClick={handleExportExcel}
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    📊 Excel{previewOnly ? " · first " + exportRows.length + " rows" : ""}
                                </button>
                                <button
                                    className="btn btn-secondary"
                                    onClick={handleExportImage}
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    🖼️ Image
                                </button>
                                <button
                                    className="btn btn-secondary"
                                    onClick={handleReadAloud}
                                    disabled={ttsLoading}
                                    title="Read the AI narration aloud"
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    {ttsLoading ? '⏳...' : ttsAudio ? '⏹️ Stop' : '🔊 Read Aloud'}
                                </button>
                                <button
                                    className="btn btn-secondary"
                                    onClick={() => setShowSaveModal(true)}
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    💾 Save Query
                                </button>
                                <button
                                    className="btn btn-secondary"
                                    onClick={() => setShowReportModal(true)}
                                    style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                                >
                                    📄 PDF Report
                                </button>
                                {addedToDashboard && (
                                    <Link to="/dashboard" className="btn btn-primary" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                                        📊 View Dashboard
                                    </Link>
                                )}
                            </div>
                        </div>
                        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>
                            {result.explanation}
                        </p>
                        <details className="calculation-details"><summary>Calculation details</summary>
                            <code className="history-code">{result.generated_code}</code></details>
                        {result.validation_warnings?.length > 0 && (
                            <div className="alert alert-info" style={{ marginTop: 'var(--space-sm)' }}>
                                ⚠️ Warnings: {result.validation_warnings.join(', ')}
                            </div>
                        )}
                    </div>

                    {/* Anomaly Alerts */}
                    {result.anomalies?.anomaly_count > 0 && (
                        <div className="card" style={{ marginTop: 'var(--space-md)', borderLeft: '3px solid var(--color-danger)' }}>
                            <h4 style={{ color: 'var(--color-danger)', marginBottom: 'var(--space-sm)' }}>
                                ⚠️ {result.anomalies.anomaly_count} Anomal{result.anomalies.anomaly_count === 1 ? 'y' : 'ies'} Detected
                            </h4>
                            <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                                {result.anomalies.insights.map((msg, i) => (
                                    <li key={i} style={{ marginBottom: '4px' }}>{msg}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Insights */}
                    {(result.insights || result.narration || result.suggestions?.length > 0) && (
                        <div style={{ marginTop: 'var(--space-lg)' }}>
                            <InsightDisplay
                                insights={result.insights}
                                narration={result.narration}
                                suggestions={result.suggestions}
                                onSuggestionClick={handleSuggestionClick}
                            />
                        </div>
                    )}

                    {/* Link to dedicated Data Cleaning page */}
                    <div className="card" style={{ marginTop: 'var(--space-lg)', display: 'flex', alignItems: 'center', gap: '0.75rem', padding: 'var(--space-md) var(--space-lg)' }}>
                        <span style={{ fontSize: '1.2rem' }}>🧹</span>
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-primary)' }}>Need to clean your data?</div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Remove duplicates, fill missing values, and more</div>
                        </div>
                        <Link to={`/cleaning?dataset=${datasetId}`} className="btn btn-secondary" style={{ padding: '0.4rem 1rem', fontSize: '0.82rem', borderRadius: 8, textDecoration: 'none' }}>
                            Open Data Cleaning →
                        </Link>
                    </div>
                </div>
            )}
            {/* Anomaly Threshold Controls */}
            <div style={{ marginBottom: 'var(--space-md)' }}>
                <button
                    onClick={() => setShowThresholds((v) => !v)}
                    style={{
                        background: 'none', border: '1px solid var(--color-border)',
                        borderRadius: 20, padding: '0.3rem 0.9rem',
                        color: 'var(--color-text-muted)', cursor: 'pointer',
                        fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 6,
                    }}
                >
                    ⚙️ Anomaly Thresholds {showThresholds ? '▲' : '▼'}
                </button>
                {showThresholds && (
                    <div className="card" style={{ marginTop: '0.6rem', padding: '1rem 1.25rem', display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 200 }}>
                            <label style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                                <span>Z-Score Threshold</span>
                                <strong style={{ color: 'var(--color-accent)' }}>{zThreshold.toFixed(1)}</strong>
                            </label>
                            <input
                                id="z-threshold-slider"
                                type="range" min="1" max="5" step="0.1"
                                value={zThreshold}
                                onChange={(e) => setZThreshold(parseFloat(e.target.value))}
                                style={{ width: '100%', marginTop: 6, accentColor: 'var(--color-accent)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                                <span>Sensitive (1)</span><span>Strict (5)</span>
                            </div>
                        </div>
                        <div style={{ flex: 1, minWidth: 200 }}>
                            <label style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                                <span>IQR Multiplier</span>
                                <strong style={{ color: 'var(--color-accent)' }}>{iqrMultiplier.toFixed(1)}</strong>
                            </label>
                            <input
                                id="iqr-multiplier-slider"
                                type="range" min="0.5" max="3" step="0.1"
                                value={iqrMultiplier}
                                onChange={(e) => setIqrMultiplier(parseFloat(e.target.value))}
                                style={{ width: '100%', marginTop: 6, accentColor: 'var(--color-accent)' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                                <span>Tight (0.5)</span><span>Loose (3.0)</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* ── Data Preview (shows columns when dataset is selected) ── */}
            {datasetId && previewData && previewData.columns && (
                <div className="card" style={{ marginBottom: 'var(--space-md)', padding: 'var(--space-md) var(--space-lg)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <h4 style={{ color: 'var(--color-accent)', fontSize: '0.85rem', margin: 0 }}>
                            📋 Dataset Columns ({previewData.columns.length})
                        </h4>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                            Click a column name to add it to your query
                        </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {previewData.columns.map((col) => (
                            <button
                                key={col.name}
                                onClick={() => setQuery((prev) => prev ? `${prev} ${col.name}` : col.name)}
                                style={{
                                    padding: '3px 10px',
                                    fontSize: '0.75rem',
                                    borderRadius: 16,
                                    border: '1px solid var(--color-border)',
                                    background: col.semantic_type === 'numeric'
                                        ? 'rgba(108,99,255,0.12)'
                                        : col.semantic_type === 'datetime'
                                            ? 'rgba(52,152,219,0.12)'
                                            : 'rgba(46,204,113,0.12)',
                                    color: col.semantic_type === 'numeric'
                                        ? '#6c63ff'
                                        : col.semantic_type === 'datetime'
                                            ? '#3498db'
                                            : '#2ecc71',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s',
                                }}
                                title={`${col.semantic_type} — ${col.unique_count} unique values`}
                            >
                                {col.semantic_type === 'numeric' ? '🔢' : col.semantic_type === 'datetime' ? '📅' : '🏷️'}
                                {' '}{col.name}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {previewLoading && datasetId && (
                <div style={{ marginBottom: 'var(--space-md)', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    Loading dataset schema...
                </div>
            )}

            {/* Conversation History Thread */}
            {conversationHistory.length > 0 && (
                <div className="card" style={{ marginBottom: 'var(--space-lg)', maxHeight: '200px', overflowY: 'auto' }}>
                    <h4 style={{ color: 'var(--color-accent)', marginBottom: 'var(--space-sm)', fontSize: '0.85rem' }}>
                        💬 Conversation ({conversationHistory.length} queries)
                    </h4>
                    {conversationHistory.map((item, i) => (
                        <div key={i} style={{
                            padding: '6px 10px', marginBottom: '4px',
                            background: 'var(--color-bg-secondary)', borderRadius: 'var(--border-radius-sm)',
                            fontSize: '0.8rem',
                        }}>
                            <span style={{ color: 'var(--color-accent)' }}>▶</span>
                            <span style={{ marginLeft: '6px' }}>{item.query}</span>
                            <span style={{ color: 'var(--color-text-muted)', marginLeft: '8px', fontSize: '0.7rem' }}>
                                {item.timestamp}
                            </span>
                        </div>
                    ))}
                </div>
            )}

        </div>

        {/* Save Query Modal */}
        <SaveQueryModal
            open={showSaveModal}
            onClose={() => {
                setShowSaveModal(false)
                getSavedQueries().then(setSavedQueries).catch(() => {})
            }}
            datasetId={datasetId}
            query={query}
            graphType={graphType}
        />

        {/* Report Builder Modal */}
        <ReportBuilder
            open={showReportModal}
            onClose={() => setShowReportModal(false)}
            query={query}
            result={result?.result ? { data: result.result.data, columns: result.result.columns } : null}
            insights={result?.insights}
            narration={result?.narration}
        />
    </>
    )
}

export default Query
