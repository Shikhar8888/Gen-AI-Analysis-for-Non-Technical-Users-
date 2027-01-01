import React from 'react'
import {feature} from 'topojson-client'
import world from 'world-atlas/countries-110m.json'
import {markers, matchCountries, normalize} from './countryLocations'

const shapes = feature(world,world.objects.countries).features.map(country => {
    const geo = country.geometry
    const rings = geo.type === 'MultiPolygon' ? geo.coordinates.flat() : geo.coordinates
    const name = country.properties.name
    const path = rings.map(ring => 'M'+ring.map(([lon,lat]) =>
        (lon+180).toFixed(2)+','+(90-lat).toFixed(2)).join('L')+'Z').join(' ')
    return {name, key:normalize(name), path}
})
const points = markers.map(([name,lon,lat]) => ({key:normalize(name), cx:lon+180, cy:90-lat}))
const available = new Set([...shapes,...points].map(item => item.key))
const format = value => value.toLocaleString(undefined,{maximumSignificantDigits:15})

export default function CountryMap({rows,x,y}) {
    const {values, omitted, conflicts} = matchCountries(rows,x,y,available)
    const dots = points.filter(point => values.has(point.key))
    const numbers = Array.from(values.values(), entry => entry.value)
    const min = Math.min(...numbers), max = Math.max(...numbers)
    function color(entry) {
        if (!entry) return 'var(--color-border)'
        const t = max === min ? .65 : (entry.value-min)/(max-min)
        return 'hsl(247, 75%, '+(80-t*45)+'%)'
    }
    const tooltip = entry => entry.label+' · '+format(entry.value)

    return <div className="chart-container">
        <div className="plot-title">
            <h4>{y} by country</h4>
            <p>{values.size} of {rows.length} names mapped.{dots.length > 0 && ' Dots mark small countries and territories.'} See the table for every result.</p>
        </div>
        {(omitted.length > 0 || conflicts.length > 0) && <details>
            <summary>View entries left off the map</summary>
            {omitted.length > 0 && <p>Unknown location or missing value · {omitted.join(', ')}</p>}
            {conflicts.length > 0 && <p>Multiple rows for the same location · {conflicts.join(' · ')}</p>}
        </details>}
        <svg className="plot-map" viewBox="0 0 360 180" width="100%" role="img" aria-label={y+' by country'}
            shapeRendering="geometricPrecision" stroke="var(--color-bg-card)" strokeWidth=".3" fillRule="evenodd">
            {shapes.map(shape => {
                const entry = values.get(shape.key)
                return <path key={shape.key} d={shape.path} fill={color(entry)}>
                    <title>{entry ? tooltip(entry) : shape.name+' · No match'}</title>
                </path>
            })}
            {dots.map(({key,cx,cy}) => {
                const entry = values.get(key)
                return <circle key={key} cx={cx} cy={cy} r="1.12" strokeWidth=".85" vectorEffect="non-scaling-stroke"
                    stroke="var(--color-text-primary)" fill={color(entry)}>
                    <title>{tooltip(entry)}</title>
                </circle>
            })}
        </svg>
        <small>
            {numbers.length > 0 && (min === max
                ? <>{format(min)} for all mapped locations</>
                : <>Light {format(min)} <span style={{display:'inline-block',width:72,height:8,borderRadius:5,background:'linear-gradient(90deg,hsl(247,75%,80%),hsl(247,75%,35%))'}}/> Dark {format(max)}</>)}
            {numbers.length > 0 && ' · '}Natural Earth via World Atlas
        </small>
    </div>
}
