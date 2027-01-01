// Representative points for places absent at 110m. Derived from public-domain
// Natural Earth via world-atlas 2.0.2 (50m, plus 10m for Gibraltar and Tuvalu).
// Midpoint of the widest segment at mid-latitude of each largest island or
// mainland polygon. Réunion uses its individual polygon within France.
// Keeping only these coordinates avoids loading the detailed maps at runtime.
export const markers = [
    ['Åland', 20.051, 60.244],
    ['American Samoa', -170.741, -14.308],
    ['Andorra', 1.572, 42.538],
    ['Anguilla', -63.061, 18.221],
    ['Antigua and Barb.', -61.785, 17.084],
    ['Aruba', -69.984, 12.519],
    ['Ashmore and Cartier Is.', 123.584, -12.43],
    ['Bahrain', 50.549, 26.027],
    ['Barbados', -59.562, 13.19],
    ['Bermuda', -64.733, 32.323],
    ['Br. Indian Ocean Ter.', 72.419, -7.328],
    ['British Virgin Is.', -64.623, 18.422],
    ['Cabo Verde', -23.654, 15.122],
    ['Cayman Is.', -81.267, 19.328],
    ['Comoros', 43.315, -11.642],
    ['Cook Is.', -159.788, -21.218],
    ['Curaçao', -69.018, 12.213],
    ['Dominica', -61.346, 15.43],
    ['Faeroe Is.', -6.938, 62.134],
    ['Fr. Polynesia', -149.463, -17.68],
    ['Gibraltar', -5.347, 36.126],
    ['Grenada', -61.681, 12.123],
    ['Guam', 144.737, 13.44],
    ['Guernsey', -2.587, 49.467],
    ['Heard I. and McDonald Is.', 73.531, -53.076],
    ['Hong Kong', 114.114, 22.431],
    ['Indian Ocean Ter.', 105.655, -10.498],
    ['Isle of Man', -4.534, 54.233],
    ['Jersey', -2.122, 49.218],
    ['Kiribati', -157.377, 1.881],
    ['Liechtenstein', 9.526, 47.164],
    ['Macao', 113.514, 22.221],
    ['Maldives', 73.504, 4.201],
    ['Malta', 14.437, 35.899],
    ['Marshall Is.', 171.115, 7.12],
    ['Mauritius', 57.585, -20.252],
    ['Micronesia', 158.244, 6.885],
    ['Monaco', 7.41, 43.751],
    ['Montserrat', -62.188, 16.746],
    ['N. Mariana Is.', 145.744, 15.186],
    ['Nauru', 166.931, -0.52],
    ['Niue', -169.867, -19.051],
    ['Norfolk Island', 167.951, -29.055],
    ['Palau', 134.581, 7.537],
    ['Pitcairn Is.', -128.316, -24.368],
    ['Réunion', 55.541, -21.117],
    ['S. Geo. and the Is.', -36.467, -54.426],
    ['Saint Helena', -5.717, -15.955],
    ['Saint Lucia', -60.978, 13.905],
    ['Samoa', -172.433, -13.635],
    ['San Marino', 12.456, 43.941],
    ['São Tomé and Principe', 6.602, 0.226],
    ['Seychelles', 55.487, -4.672],
    ['Siachen Glacier', 77.246, 35.386],
    ['Singapore', 103.828, 1.356],
    ['Sint Maarten', -63.053, 18.044],
    ['St-Barthélemy', -62.838, 17.899],
    ['St-Martin', -63.061, 18.092],
    ['St. Kitts and Nevis', -62.742, 17.314],
    ['St. Pierre and Miquelon', -56.325, 46.947],
    ['St. Vin. and Gren.', -61.2, 13.251],
    ['Tonga', -175.246, -21.166],
    ['Turks and Caicos Is.', -71.739, 21.801],
    ['Tuvalu', 179.204, -8.501],
    ['U.S. Virgin Is.', -64.735, 17.748],
    ['Vatican', 12.435, 41.902],
    ['Wallis and Futuna Is.', -178.146, -14.278],
]

export const normalize = label => String(label).normalize('NFD')
    .replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’\.]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').trim()

// Resolve only unambiguous names. Similar names (e.g. Dominica and the
// Dominican Republic) must never be merged through fuzzy matching.
const aliases = new Map([
    ['United States of America', 'US', 'USA', 'United States'],
    ['United Kingdom', 'UK'],
    ['Dominican Rep.', 'Dominican Republic'],
    ['Central African Rep.', 'Central African Republic'],
    ['Eq. Guinea', 'Equatorial Guinea'],
    ['Bosnia and Herz.', 'Bosnia and Herzegovina'],
    ['Congo', 'Congo, Rep.', 'Republic of the Congo'],
    ['Dem. Rep. Congo', 'Congo, Dem. Rep.', 'Democratic Republic of the Congo', 'DR Congo', 'DRC'],
    ['South Korea', 'Korea, Rep.', 'Republic of Korea'],
    ['North Korea', 'Korea, Dem. Rep.', 'Korea, Dem. People’s Rep.'],
    ['Palestine', 'West Bank and Gaza'],
    ['Hong Kong', 'Hong Kong, China', 'Hong Kong SAR, China'],
    ['Czechia', 'Czech Republic'],
    ['Slovakia', 'Slovak Republic'],
    ['Yemen', 'Yemen, Rep.'],
    ['eSwatini', 'Swaziland'],
    ["Côte d'Ivoire", 'Ivory Coast'],
    ['Cabo Verde', 'Cape Verde'],
    ['Macedonia', 'North Macedonia'],
    ['S. Sudan', 'South Sudan'],
    ['Russia', 'Russian Federation'],
    ['Turkey', 'Türkiye'],
    ['United Arab Emirates', 'UAE'],
    ['Antigua and Barb.', 'Antigua and Barbuda'],
    ['Solomon Is.', 'Solomon Islands'],
    ['Marshall Is.', 'Marshall Islands'],
    ['St. Kitts and Nevis', 'Saint Kitts and Nevis'],
    ['St. Vin. and Gren.', 'Saint Vincent and the Grenadines'],
].flatMap(([name,...others]) => others.map(other => [normalize(other), normalize(name)])))

export function matchCountries(rows, x, y, available) {
    const groups = new Map()
    const omitted = []
    for (const row of rows) {
        const label = String(row[x])
        const key = normalize(label)
        const name = aliases.get(key) ?? key
        if (!available.has(name) || !Number.isFinite(row[y])) {
            omitted.push(label)
            continue
        }
        if (!groups.has(name)) groups.set(name, [])
        groups.get(name).push({label, value: row[y]})
    }
    const values = new Map()
    const conflicts = []
    for (const [name, entries] of groups) {
        if (entries.length === 1) values.set(name, entries[0])
        else conflicts.push(entries.map(e => e.label).join(' / '))
    }
    return {values, omitted, conflicts}
}
