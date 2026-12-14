import React, { useState } from 'react'
import ChartRenderer from './ChartRenderer'

export default function ResultValues({ data, visualization }) {
    const [open, setOpen] = useState(false)
    if (!data?.length || !visualization || visualization.chart_type === 'table') return null
    const { bins, plot_data, row_count } = visualization
    const completeSeries = plot_data?.length === row_count && row_count > data.length
    const rows = completeSeries ? plot_data : data
    const preview = row_count > rows.length
    const label = preview
        ? 'Preview ' + rows.length + ' of ' + row_count.toLocaleString() + ' rows'
        : 'View the calculated values'
    return <>
        {bins && <details className="result-values">
            <summary>View frequencies by range</summary>
            <div className="data-table-container">
                <table className="data-table"><thead><tr><th>Range</th><th>Count</th></tr></thead>
                    <tbody>{bins.map(({ lower, upper, count }, i) => <tr key={i}>
                        <td>{lower} ≤ value {i === bins.length - 1 ? '≤' : '<'} {upper}</td>
                        <td>{count.toLocaleString()}</td>
                    </tr>)}</tbody>
                </table>
            </div>
        </details>}
        <details className="result-values" onToggle={e => setOpen(e.currentTarget.open)}>
            <summary>{label}</summary>
            {open && <ChartRenderer data={rows} visualization={{ chart_type: 'table' }} compact />}
        </details>
    </>
}
