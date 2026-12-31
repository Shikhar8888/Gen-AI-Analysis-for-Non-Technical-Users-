import React, { useEffect, useRef } from 'react'

const formatTick = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4, notation: 'compact' })

// One canvas keeps thousands of individual observations interactive without thousands of DOM nodes.
export default function DenseScatter({ points, xLabel, yLabel, height, accent }) {
    const canvasRef = useRef(null)
    const readout = useRef(null)
    useEffect(() => {
        const canvas = canvasRef.current
        const ctx = canvas.getContext('2d')
        const xs = points.map(pair => pair[0])
        const ys = points.map(pair => pair[1])
        const xmin = Math.min(...xs), xmax = Math.max(...xs)
        const ymin = Math.min(...ys), ymax = Math.max(...ys)
        const left = 55, top = 12, bottom = height - 42
        const py = y => bottom - (ymax === ymin ? 0.5 : (y - ymin) / (ymax - ymin)) * (bottom - top)
        let right
        const px = x => left + (xmax === xmin ? 0.5 : (x - xmin) / (xmax - xmin)) * (right - left)
        function draw() {
            const width = canvas.clientWidth
            if (width < 100) return
            const scale = window.devicePixelRatio || 1
            canvas.width = width * scale
            canvas.height = height * scale
            ctx.scale(scale, scale)
            right = width - 26
            const style = getComputedStyle(canvas)
            ctx.fillStyle = style.color
            ctx.strokeStyle = style.getPropertyValue('--color-border')
            ctx.font = '500 11px ' + style.fontFamily
            ctx.setLineDash([3,4])
            ctx.textAlign = 'right'
            const ySteps = ymin === ymax ? 0 : 4
            for (let i = 0; i <= ySteps; i++) {
                const value = ymin + (ymax - ymin) * i / (ySteps || 1)
                ctx.fillText(formatTick.format(value), left - 8, py(value) + 4)
                ctx.beginPath()
                ctx.moveTo(left, py(value))
                ctx.lineTo(right, py(value))
                ctx.stroke()
            }
            ctx.textAlign = 'center'
            const xSteps = xmin === xmax ? 0 : Math.max(2, Math.floor((right - left) / 64))
            for (let i = 0; i <= xSteps; i++) {
                const value = xmin + (xmax - xmin) * i / (xSteps || 1)
                ctx.fillText(formatTick.format(value), px(value), bottom + 16)
            }
            ctx.fillText(xLabel, (left + right) / 2, height - 6, right - left)
            ctx.save()
            ctx.translate(11, (top + bottom) / 2)
            ctx.rotate(-Math.PI / 2)
            ctx.fillText(yLabel, 0, 0, bottom - top)
            ctx.restore()
            ctx.fillStyle = accent
            ctx.globalAlpha = points.length > 1000 ? .45 : .75
            for (const [x, y] of points) ctx.fillRect(px(x) - 1, py(y) - 1, 2.3, 2.3)
        }
        function inspect(event) {
            let closest = null
            let distance = 100
            for (const pair of points) {
                const d = (px(pair[0]) - event.offsetX) ** 2 + (py(pair[1]) - event.offsetY) ** 2
                if (d < distance) {
                    distance = d
                    closest = pair
                }
            }
            readout.current.textContent = closest ? xLabel + ' ' + closest[0] + ' · ' + yLabel + ' ' + closest[1] : ''
        }
        function clear() { readout.current.textContent = '' }
        const resize = new ResizeObserver(draw)
        resize.observe(canvas)
        const theme = new MutationObserver(draw)
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
        canvas.addEventListener('pointermove', inspect)
        canvas.addEventListener('pointerleave', clear)
        return () => {
            resize.disconnect()
            theme.disconnect()
            canvas.removeEventListener('pointermove', inspect)
            canvas.removeEventListener('pointerleave', clear)
        }
    }, [points, xLabel, yLabel, height, accent])
    return <>
        <canvas ref={canvasRef} role="img" aria-label={points.length.toLocaleString() + ' observations of ' + xLabel + ' and ' + yLabel}
            style={{ display: 'block', width: '100%', height, color: 'var(--color-text-secondary)',cursor:'crosshair' }} />
        <div ref={readout} style={{ minHeight: 20, textAlign: 'center', fontSize: '0.82rem' }} />
    </>
}
