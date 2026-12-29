import api from './axiosClient'

const useStatic = import.meta.env.VITE_STATIC_SAMPLES === 'true'
const files = new Map()

// Only build-time synthetic files are cached. Uploaded data always goes to the API.
function readSample(name) {
    if (!files.has(name)) {
        const request = fetch('/samples/' + name + '.json', {credentials: 'omit'})
            .then(response => {
                if (!response.ok) throw new Error('Sample unavailable')
                return response.json()
            })
            .catch(error => {
                files.delete(name)
                throw error
            })
        files.set(name, request)
    }
    return files.get(name)
}

export const sampleCSV = index => useStatic
    ? '/samples/' + index + '.csv'
    : (import.meta.env.VITE_API_URL || '') + '/api/studio/samples/' + index

export async function templates() {
    if (useStatic) return readSample('templates')
    return (await api.get('/studio/templates')).data
}

export async function sampleReport(index, options = {}) {
    if (!useStatic) return (await api.post('/studio/samples/' + index, options)).data
    if (!Number.isInteger(index) || index < 0 || index >= (await templates()).length) {
        throw new Error('Unknown sample')
    }
    const {defaults, reports} = await readSample(index)
    const settings = Object.fromEntries(Object.entries(defaults).map(([key, value]) =>
        [key, options?.[key] ?? value]))
    if (!settings.metric) settings.method = 'count'
    const match = reports.find(report =>
        Object.keys(defaults).every(key => report.settings[key] === settings[key]))
    if (!match) throw new Error('Invalid sample filters')
    return match
}
