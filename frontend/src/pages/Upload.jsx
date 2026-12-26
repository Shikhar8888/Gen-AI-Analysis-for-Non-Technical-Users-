/**
 * ============================================================
 * Upload Page — Aether Flow Design
 * ============================================================
 * Premium drag-and-drop upload with glassmorphic zone,
 * animated success states, and polished results display.
 * ============================================================
 */

import React, { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import Explorer from '../components/Explorer'
import { uploadDataset } from '../api/datasets'

function Upload() {
    const [file, setFile] = useState(()=>window.pendingSpreadsheet||null)
    React.useEffect(()=>{delete window.pendingSpreadsheet},[])
    const [sheet,setSheet]=useState('')
    async function importSheet(){
        const id=sheet.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/)?.[1]
        if(!id){setError('Enter a Google Sheets sharing URL.');return}
        const gid=sheet.match(/[?#&]gid=(\d+)/)?.[1]||'0'
        setUploading(true)
        try {
            const response=await fetch('https://docs.google.com/spreadsheets/d/'+id+'/export?format=csv&gid='+gid,{credentials:'omit'})
            if(!response.ok||!response.headers.get('content-type')?.includes('csv'))throw Error()
            chooseFile(new File([await response.blob()],'sheet-'+gid+'.csv',{type:'text/csv'}))
        }catch{setError('This tab could not be read. For private or restricted sheets, download CSV and upload it here.')}
        finally{setUploading(false)}
    }
    const [dragOver, setDragOver] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [result, setResult] = useState(null)
    const [error, setError] = useState('')
    const fileInput = useRef(null)

    const chooseFile = (next) => {
        if (!next) return
        setResult(null)
        setError('')
        if (!/\.(csv|xlsx|xls)$/i.test(next.name)) {
            setFile(null)
            setError('Choose a CSV or Excel file.')
            return
        }
        setFile(next)
    }

    const handleDrop = (e) => {
        e.preventDefault()
        setDragOver(false)
        const droppedFile = e.dataTransfer.files[0]
        if (droppedFile && !uploading) chooseFile(droppedFile)
    }

    const handleUpload = async () => {
        if (!file) return
        setUploading(true)
        setError('')
        setResult(null)
        try {
            const data = await uploadDataset(file)
            setResult(data)
            // Gap 18: Reset file state after successful upload
            setFile(null)
            if (fileInput.current) fileInput.current.value = ''
        } catch (err) {
            setError(err.response?.data?.detail || 'Upload failed')
        } finally {
            setUploading(false)
        }
    }

    const formatFileSize = (bytes) => {
        if (bytes < 1024) return `${bytes} B`
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    }

    return (
        <div>
            <h1 className="page-title" style={{ animation: 'fadeIn 0.4s ease' }}>Upload Dataset</h1>
            <p className="page-subtitle" style={{ animation: 'fadeIn 0.6s ease' }}>
                Upload a CSV or Excel file for AI-powered analysis
            </p>

            {/* Upload Zone */}
            <div
                className={`upload-zone ${dragOver ? 'dragover' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                role="button" tabIndex={uploading ? -1 : 0} aria-disabled={uploading} aria-label="Choose dataset file"
                onKeyDown={e => {
                    if (!uploading && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault()
                        fileInput.current?.click()
                    }
                }}
                onClick={() => !uploading && fileInput.current?.click()}
                style={{ animation: 'fadeIn 0.5s ease' }}
            >
                <div className="upload-icon">
                    {file ? '✓' : '↑'}
                </div>
                <p style={{
                    fontSize: '1.1rem',
                    marginBottom: '0.5rem',
                    fontWeight: 600,
                    color: file ? 'var(--color-accent)' : 'var(--color-text-primary)',
                }}>
                    {file ? file.name : 'Drag & drop your file here'}
                </p>
                {file ? (
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                        {formatFileSize(file.size)} • Click to change
                    </p>
                ) : (
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                        or click to browse — supports <span style={{ color: 'var(--color-accent)' }}>.csv</span>, <span style={{ color: 'var(--color-accent)' }}>.xlsx</span>, <span style={{ color: 'var(--color-accent)' }}>.xls</span>
                    </p>
                )}
                <input
                    ref={fileInput}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    style={{ display: 'none' }}
                    onChange={(e) => chooseFile(e.target.files[0])}
                />
            </div>

            {/* Upload Button */}
            {file && (
                <div style={{
                    marginTop: 'var(--space-lg)',
                    textAlign: 'center',
                    animation: 'fadeIn 0.3s ease',
                }}>
                    <button
                        className="btn btn-primary"
                        onClick={handleUpload}
                        disabled={uploading}
                        style={{
                            padding: '0.85rem 2.5rem',
                            fontSize: '1rem',
                            borderRadius: '12px',
                        }}
                    >
                        {uploading ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <span className="spinner" style={{ width: 18, height: 18 }} />
                                Uploading & Validating...
                            </span>
                        ) : 'Upload dataset'}
                    </button>
                </div>
            )}

            <details className="sheet-box"><summary>Import a public Google Sheets tab</summary>
                <p>Read a CSV copy of a publicly accessible tab. Import again for a fresh snapshot.</p>
                <div className="controls"><input type="url" placeholder="Google Sheets link" aria-label="Google Sheets link" value={sheet} onChange={e=>setSheet(e.target.value)}/>
                <button disabled={uploading||!sheet} onClick={importSheet}>Fetch CSV</button></div>
            </details>
            {error && (
                <div className="alert alert-error" style={{ marginTop: 'var(--space-lg)', animation: 'fadeIn 0.3s ease' }}>
                    {error}
                </div>
            )}

            {/* Results */}
            {result && (
                <div style={{ marginTop: 'var(--space-xl)', animation: 'fadeIn 0.4s ease' }}>
                    <div className="alert alert-success">
                        <strong>{result.filename}</strong> is ready to analyze.
                    </div>

                    <Explorer fileId={result.dataset_id} />
                    <div style={{
                        display: 'flex', gap: '0.75rem', marginTop: 'var(--space-md)',
                        justifyContent: 'center', flexWrap: 'wrap',
                    }}>
                        <Link
                            to={`/query?dataset=${result.dataset_id}`}
                            className="btn btn-primary"
                            style={{
                                padding: '0.65rem 1.5rem',
                                fontSize: '0.9rem',
                                borderRadius: '10px',
                                textDecoration: 'none',
                            }}
                        >
                            Ask about this dataset
                        </Link>
                        <Link
                            to={`/profile?dataset=${result.dataset_id}`}
                            className="btn btn-secondary"
                            style={{
                                padding: '0.65rem 1.5rem',
                                fontSize: '0.9rem',
                                borderRadius: '10px',
                                textDecoration: 'none',
                            }}
                        >
                            View data profile
                        </Link>
                        <Link
                            to={`/cleaning?dataset=${result.dataset_id}`}
                            className="btn btn-secondary"
                            style={{
                                padding: '0.65rem 1.5rem',
                                fontSize: '0.9rem',
                                borderRadius: '10px',
                                textDecoration: 'none',
                            }}
                        >
                            Clean data
                        </Link>
                        <button
                            className="btn btn-secondary"
                            onClick={() => { setResult(null); setError('') }}
                            style={{
                                padding: '0.65rem 1.5rem',
                                fontSize: '0.9rem',
                                borderRadius: '10px',
                            }}
                        >
                            Upload another file
                        </button>
                    </div>

                    <div className="grid-2" style={{ marginTop: 'var(--space-xl)' }}>
                        {/* Data Profile */}
                        <div className="card">
                            <h3 style={{
                                background: 'var(--gradient-primary)',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                backgroundClip: 'text',
                                fontWeight: 700,
                                marginBottom: 'var(--space-md)',
                            }}>
                                📊 Data Profile
                            </h3>
                            <div className="profile-grid">
                                <span className="profile-key">Rows</span>
                                <span className="profile-value">{result.profile.rows?.toLocaleString()}</span>
                                <span className="profile-key">Columns</span>
                                <span className="profile-value">{result.profile.columns}</span>
                                <span className="profile-key">Duplicate Rows</span>
                                <span className="profile-value">{result.profile.duplicate_rows}</span>
                            </div>

                            <h4 style={{
                                marginTop: 'var(--space-lg)',
                                marginBottom: 'var(--space-sm)',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                color: 'var(--color-text-muted)',
                            }}>
                                Missing Values
                            </h4>
                            <div className="profile-grid">
                                {Object.entries(result.profile.missing_values || {}).map(([col, count]) => (
                                    <React.Fragment key={col}>
                                        <span className="profile-key">{col}</span>
                                        <span className="profile-value" style={{
                                            color: count > 0 ? '#F59E0B' : '#10B981',
                                        }}>
                                            {count}
                                        </span>
                                    </React.Fragment>
                                ))}
                            </div>
                        </div>

                        {/* Schema */}
                        <div className="card">
                            <h3 style={{
                                background: 'var(--gradient-primary)',
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                backgroundClip: 'text',
                                fontWeight: 700,
                                marginBottom: 'var(--space-md)',
                            }}>
                                🔍 Schema
                            </h3>
                            {result.schema.columns.map((col, i) => (
                                <div key={col.name} style={{
                                    padding: '0.65rem 0',
                                    borderBottom: i < result.schema.columns.length - 1
                                        ? '1px solid rgba(74,68,85,0.15)'
                                        : 'none',
                                    fontSize: '0.85rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                }}>
                                    <strong style={{ color: 'var(--color-text-primary)' }}>{col.name}</strong>
                                    <span className="badge" style={{
                                        background: 'rgba(124,58,237,0.12)',
                                        color: 'var(--color-accent)',
                                        fontSize: '0.65rem',
                                    }}>
                                        {col.semantic_type}
                                    </span>
                                    <span style={{
                                        color: 'var(--color-text-muted)',
                                        marginLeft: 'auto',
                                        fontSize: '0.75rem',
                                    }}>
                                        {col.unique_count} unique
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

export default Upload
