// Copies Home Assistant sensors into Signal K over the Home Assistant WebSocket
// API. It only reads: nothing is ever sent to a device.

const PREFIX = 'sensors.homeAssistant.'
const REPEAT_MS = 60000
const RETRY_FIRST_MS = 5000
const RETRY_MAX_MS = 300000
const DOMAINS = ['sensor', 'binary_sensor']

// Home Assistant unit -> [Signal K unit, conversion to it]
const UNITS = {
  '°C': ['K', (v) => v + 273.15],
  '°F': ['K', (v) => (v - 32) * 5 / 9 + 273.15],
  '%': ['ratio', (v) => v / 100],
  V: ['V', (v) => v],
  mV: ['V', (v) => v / 1000],
  A: ['A', (v) => v],
  mA: ['A', (v) => v / 1000],
  W: ['W', (v) => v],
  kW: ['W', (v) => v * 1000],
  Wh: ['J', (v) => v * 3600],
  kWh: ['J', (v) => v * 3600000],
  Pa: ['Pa', (v) => v],
  hPa: ['Pa', (v) => v * 100],
  mbar: ['Pa', (v) => v * 100],
  ppm: ['ratio', (v) => v / 1e6],
  Hz: ['Hz', (v) => v],
  s: ['s', (v) => v],
  min: ['s', (v) => v * 60],
  h: ['s', (v) => v * 3600]
}

const pathFor = (entityId) => PREFIX + entityId.split('.')[1]
  .split(/[^A-Za-z0-9]+/)
  .filter(Boolean)
  .map((word, i) => i ? word[0].toUpperCase() + word.slice(1) : word)
  .join('')

// null means Home Assistant has no value: better that than an old one.
function convert (entityId, state) {
  const value = state ? state.state : undefined
  if (value === undefined || value === '' || value === 'unavailable' || value === 'unknown') return null
  if (entityId.startsWith('binary_sensor.')) return value === 'on' ? 1 : 0
  const number = Number(value)
  if (!Number.isFinite(number)) return value
  const unit = UNITS[(state.attributes || {}).unit_of_measurement]
  return unit ? Math.round(unit[1](number) * 1e6) / 1e6 : number
}

function metaFor (state) {
  const attributes = state.attributes || {}
  const meta = {}
  if (attributes.friendly_name) meta.displayName = attributes.friendly_name
  const unit = attributes.unit_of_measurement
  if (unit) meta.units = UNITS[unit] ? UNITS[unit][0] : unit
  return meta
}

const socketAddress = (url) => {
  const address = new URL('/api/websocket', url.replace('{host}', 'localhost'))
  address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
  return address.href
}

module.exports = (app, id, {
  WebSocketImpl = globalThis.WebSocket,
  schedule = setTimeout,
  cancel = clearTimeout
} = {}) => {
  let socket
  let retryTimer
  let repeatTimer
  let retryMs = RETRY_FIRST_MS
  let stopped = true
  let selected = new Set()
  const current = new Map() // entity id -> state object
  const described = new Set() // paths whose metadata was sent

  const publish = (entityIds, clear = false) => {
    const values = []
    const meta = []
    for (const entityId of entityIds) {
      const state = current.get(entityId)
      if (!state) continue
      const path = pathFor(entityId)
      values.push({ path, value: clear ? null : convert(entityId, state) })
      if (!described.has(path)) {
        described.add(path)
        meta.push({ path, value: metaFor(state) })
      }
    }
    if (!values.length) return
    app.handleMessage(id, { updates: [meta.length ? { values, meta } : { values }] })
  }

  const status = (text) => { if (app.setPluginStatus) app.setPluginStatus(text) }
  const failure = (text) => { if (app.setPluginError) app.setPluginError(text) }

  function connect (url, token, integrations) {
    let nextId = 0
    let registryId
    let statesId
    let pingId
    let answered = true
    const ws = new WebSocketImpl(socketAddress(url))
    socket = ws

    const send = (message) => ws.send(JSON.stringify(message))
    const ask = (type, extra) => { const msgId = ++nextId; send({ id: msgId, type, ...extra }); return msgId }

    const drop = () => {
      if (socket !== ws) return
      socket = undefined
      cancel(repeatTimer)
      // Say "no value" rather than leave the last reading looking current.
      publish([...current.keys()], true)
      current.clear()
      if (stopped) return
      failure(`No connection to Home Assistant, retrying in ${Math.round(retryMs / 1000)} s`)
      retryTimer = schedule(() => connect(url, token, integrations), retryMs)
      retryMs = Math.min(retryMs * 2, RETRY_MAX_MS)
    }

    // While connected, what Home Assistant holds is still the value: repeat it,
    // and check that the connection is really alive.
    const repeat = () => {
      if (socket !== ws) return
      if (!answered) {
        ws.close()
        drop()
        return
      }
      answered = false
      pingId = ask('ping')
      publish([...current.keys()])
      repeatTimer = schedule(repeat, REPEAT_MS)
    }

    ws.onmessage = (event) => {
      if (socket !== ws) return
      let message
      try { message = JSON.parse(event.data) } catch (e) { return }
      answered = true
      if (message.type === 'auth_required') {
        send({ type: 'auth', access_token: token })
      } else if (message.type === 'auth_invalid') {
        // Retrying a bad token would get this address banned by Home Assistant.
        stopped = true
        socket = undefined
        ws.close()
        failure('Home Assistant rejected the access token. Paste a new one and save.')
      } else if (message.type === 'auth_ok') {
        retryMs = RETRY_FIRST_MS
        ask('subscribe_events', { event_type: 'state_changed' })
        ask('subscribe_events', { event_type: 'entity_registry_updated' })
        registryId = ask('config/entity_registry/list')
        repeatTimer = schedule(repeat, REPEAT_MS)
      } else if (message.type === 'result' && message.id !== pingId) {
        if (message.success === false) {
          failure(`Home Assistant refused a request: ${message.error && message.error.message}`)
        } else if (message.id === registryId) {
          const before = selected
          selected = new Set(message.result
            .filter((e) => integrations.includes(e.platform) && !e.disabled_by && e.entity_category !== 'config')
            .map((e) => e.entity_id)
            .filter((entityId) => DOMAINS.includes(entityId.split('.')[0])))
          const gone = [...before].filter((entityId) => !selected.has(entityId))
          publish(gone, true)
          gone.forEach((entityId) => current.delete(entityId))
          statesId = ask('get_states')
        } else if (message.id === statesId) {
          for (const state of message.result) {
            if (selected.has(state.entity_id)) current.set(state.entity_id, state)
          }
          publish([...current.keys()])
          status(`${current.size} Home Assistant sensors in Signal K`)
        }
      } else if (message.type === 'event') {
        const { event_type: type, data } = message.event
        if (type === 'entity_registry_updated') {
          registryId = ask('config/entity_registry/list')
        } else if (selected.has(data.entity_id)) {
          if (data.new_state) {
            current.set(data.entity_id, data.new_state)
            publish([data.entity_id])
          } else {
            publish([data.entity_id], true)
            current.delete(data.entity_id)
          }
        }
      }
    }
    ws.onerror = () => {}
    ws.onclose = drop
  }

  return {
    start ({ url, token, integrations }) {
      this.stop()
      if (!WebSocketImpl) return failure('Copying sensors needs Node.js 22 or later')
      if (!token) return failure('Paste a Home Assistant access token to copy its sensors')
      const list = String(integrations || '').split(',').map((s) => s.trim()).filter(Boolean)
      if (!list.length) return failure('Name at least one Home Assistant integration to copy')
      stopped = false
      retryMs = RETRY_FIRST_MS
      described.clear()
      try {
        connect(url, token.trim(), list)
      } catch (e) {
        failure(`Cannot connect to Home Assistant: ${e.message}`)
      }
    },
    stop () {
      stopped = true
      cancel(retryTimer)
      cancel(repeatTimer)
      const ws = socket
      socket = undefined
      publish([...current.keys()], true)
      current.clear()
      selected = new Set()
      if (ws) ws.close()
    }
  }
}

module.exports.pathFor = pathFor
module.exports.convert = convert
