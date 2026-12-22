// Copies Home Assistant sensors into Signal K over the Home Assistant WebSocket
// API. It only reads: nothing is ever sent to a device.

const PREFIX = 'sensors.homeAssistant.'
const ALARMS = 'notifications.sensors.homeAssistant.'
const REPEAT_MS = 60000
const WATCH_MS = 45000
// An alarm sensor with no reading for this long is reported.
const OFFLINE_MS = 10 * 60 * 1000
// A choice for a sensor that Home Assistant no longer has is forgotten after this.
const FORGET_MS = 7 * 24 * 3600 * 1000
const RETRY_FIRST_MS = 5000
const RETRY_MAX_MS = 60000
const CONNECT_MS = 30000
const DOMAINS = ['sensor', 'binary_sensor']
const LOOPING = ['signalk_ha']
const PATH = /^[A-Za-z0-9]+(\.[A-Za-z0-9]+)+$/
// Paths that steer the boat or raise alarms: a cloud sensor must not feed them.
const RESERVED = /^(navigation|steering|notifications|environment\.wind|environment\.depth)(\.|$)/

// Common Signal K paths, offered by unit. Any other path can be typed.
const INSIDE = ['', '.mainCabin', '.forwardCabin', '.engineRoom', '.refrigerator', '.freezer']
const SUGGESTIONS = {
  K: [
    ...INSIDE.map((zone) => `environment.inside${zone}.temperature`),
    'environment.outside.temperature', 'environment.water.temperature',
    'electrical.batteries.house.temperature', 'electrical.batteries.start.temperature',
    'propulsion.main.temperature'
  ],
  ratio: [
    ...INSIDE.map((zone) => `environment.inside${zone}.relativeHumidity`),
    'environment.outside.relativeHumidity'
  ],
  V: ['electrical.ac.shorePower.phase.single.lineNeutralVoltage'],
  A: ['electrical.ac.shorePower.phase.single.current'],
  W: ['electrical.ac.shorePower.phase.single.realPower']
}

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

const tidy = (text) => String(text || '').replace(/\s+/g, ' ').trim()

// Home Assistant joins device and sensor with a space, which reads badly:
// "Dehumidifier Total energy" becomes "Dehumidifier: Total energy".
function nameFor (friendlyName, deviceName) {
  const name = tidy(friendlyName)
  const device = tidy(deviceName)
  return device && name.startsWith(device + ' ') ? `${device}: ${name.slice(device.length + 1)}` : name
}

function metaFor (state, deviceName) {
  const attributes = state.attributes || {}
  const meta = {}
  if (attributes.friendly_name) meta.displayName = nameFor(attributes.friendly_name, deviceName)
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
  cancel = clearTimeout,
  now = Date.now,
  save = () => {} // called with the choices whenever the plugin itself changes them
} = {}) => {
  let socket
  let retryTimer
  let repeatTimer
  let retryMs = RETRY_FIRST_MS
  let stopped = true
  let selected = new Set()
  let devices = new Map() // device id -> { name, manufacturer, model, ... }
  let deviceOf = new Map() // entity id -> device name
  let deviceIdOf = new Map() // entity id -> device id
  let platformOf = new Map() // entity id -> integration
  let found = [] // [{ name, count }]: the integrations that have sensors
  const current = new Map() // entity id -> state object
  const described = new Set() // paths whose metadata was sent
  const raised = new Map() // entity id -> name, for the alarms now active
  let choices = {} // entity id -> { send: true }, { alarm }, { path }, { name } and/or { gone }
  let legacy = false // choices written by 0.3.0, where "send" was the default
  let watchTimer
  const offlineSince = new Map() // entity id -> when an alarm sensor lost its reading
  const offlineWarned = new Set()
  let connected = false
  let skipped = [] // listed integrations that were left out

  // A sensor is sent only when it was ticked: new ones start unticked.
  const sends = (entityId) => !!(choices[entityId] && choices[entityId].send === true)
  // A sensor and a binary sensor may share their Home Assistant id.
  const defaultPath = (entityId) => {
    const [domain, object] = entityId.split('.')
    return pathFor(entityId) + (domain === 'binary_sensor' && selected.has(`sensor.${object}`) ? 'Binary' : '')
  }
  const pathOf = (entityId) => (choices[entityId] && choices[entityId].path) || defaultPath(entityId)
  const givenName = (entityId) => (choices[entityId] && choices[entityId].name) || ''
  const autoName = (entityId, state) => metaFor(state, deviceOf.get(entityId)).displayName || entityId
  const nameOf = (entityId, state) => givenName(entityId) || autoName(entityId, state)
  // Another plugin may already publish the path that was chosen.
  const otherSource = (path) => {
    try {
      const node = app.getSelfPath && app.getSelfPath(path)
      return node && node.$source && node.$source !== id && node.value !== null && node.value !== undefined ? String(node.$source) : ''
    } catch (e) {
      return ''
    }
  }

  const publish = (entityIds, clear = false) => {
    const values = []
    const meta = []
    for (const entityId of entityIds) {
      const state = current.get(entityId)
      if (!state || !sends(entityId)) continue
      const path = pathOf(entityId)
      values.push({ path, value: clear ? null : convert(entityId, state) })
      if (!described.has(path)) {
        described.add(path)
        meta.push({ path, value: { ...metaFor(state, deviceOf.get(entityId)), displayName: nameOf(entityId, state) } })
      }
    }
    if (!values.length) return
    app.handleMessage(id, { updates: [meta.length ? { values, meta } : { values }] })
  }

  const METHODS = { normal: [], warn: ['visual'] }
  const notify = (entityId, state, message, suffix = '') => app.handleMessage(id, {
    updates: [{
      values: [{
        path: ALARMS + pathFor(entityId).slice(PREFIX.length) + suffix,
        value: { state, method: METHODS[state] || ['visual', 'sound'], message, timestamp: new Date().toISOString() }
      }]
    }]
  })

  const clearAlarm = (entityId, why) => {
    const name = raised.get(entityId)
    raised.delete(entityId)
    notify(entityId, 'normal', `${name}: ${why}`)
  }

  // An alarm is raised when a marked sensor turns on and cleared only when it
  // reads off again: losing the sensor or the connection does not clear it.
  const watchAlarms = (entityIds) => {
    for (const entityId of entityIds) {
      const state = current.get(entityId)
      const marked = !!(choices[entityId] && choices[entityId].alarm)
      if (raised.has(entityId) && !marked) clearAlarm(entityId, 'no longer watched')
      else if (!state || !marked) continue
      else if (state.state === 'on' && !raised.has(entityId)) {
        const name = nameOf(entityId, state)
        raised.set(entityId, name)
        notify(entityId, 'alarm', name)
      } else if (state.state === 'off' && raised.has(entityId)) clearAlarm(entityId, 'back to normal')
    }
  }

  const alarmName = (entityId) => (current.has(entityId) ? nameOf(entityId, current.get(entityId)) : givenName(entityId) || entityId)
  const unreadable = (entityId) => {
    const state = current.get(entityId)
    return !state || state.state === 'unavailable' || state.state === 'unknown'
  }
  const clearOffline = (entityId) => {
    offlineSince.delete(entityId)
    if (offlineWarned.delete(entityId)) notify(entityId, 'normal', `${alarmName(entityId)}: readings are back`, 'Offline')
  }

  // A sensor marked as an alarm that Home Assistant cannot read protects
  // nobody, so say so once it has been silent for a while.
  const watchOffline = () => {
    // No longer an alarm, or forgotten altogether: nothing left to report.
    for (const entityId of [...offlineSince.keys(), ...offlineWarned]) {
      if (!(choices[entityId] && choices[entityId].alarm)) clearOffline(entityId)
    }
    for (const entityId of Object.keys(choices)) {
      if (!choices[entityId].alarm) continue
      if (!unreadable(entityId)) { clearOffline(entityId); continue }
      if (!offlineSince.has(entityId)) offlineSince.set(entityId, now())
      if (now() - offlineSince.get(entityId) >= OFFLINE_MS && !offlineWarned.has(entityId)) {
        offlineWarned.add(entityId)
        notify(entityId, 'warn', `${alarmName(entityId)}: no reading from Home Assistant for ${Math.round(OFFLINE_MS / 60000)} minutes, so it cannot raise its alarm`, 'Offline')
      }
    }
  }
  const watchTick = () => {
    watchOffline()
    watchTimer = schedule(watchTick, WATCH_MS)
  }

  // What was ticked in 0.3.0 stays ticked: only what comes later starts unticked.
  const migrate = () => {
    if (!legacy) return false
    legacy = false
    for (const entityId of selected) if (!choices[entityId]) choices[entityId] = {}
    for (const choice of Object.values(choices)) if (choice.send === undefined) choice.send = true
    return true
  }

  // Forget the choices of sensors Home Assistant no longer has, after a week.
  // An alarm is never forgotten by itself: the page offers Forget instead.
  const sweep = () => {
    let changed = false
    for (const entityId of Object.keys(choices)) {
      const choice = choices[entityId]
      if (selected.has(entityId)) {
        if (choice.gone !== undefined) { delete choice.gone; changed = true }
        continue
      }
      if (choice.gone === undefined) { choice.gone = now(); changed = true } else if (!choice.alarm && now() - choice.gone >= FORGET_MS) {
        delete choices[entityId]
        changed = true
      }
    }
    return changed
  }

  const status = (text) => { if (app.setPluginStatus) app.setPluginStatus(text) }
  const count = () => status(`${[...current.keys()].filter(sends).length} of ${current.size} Home Assistant sensors in Signal K` + (skipped.length ? ` (${skipped.join(', ')} left out: its data would go round in a circle)` : ''))
  const failure = (text) => { if (app.setPluginError) app.setPluginError(text) }

  function connect (url, token, integrations) {
    let nextId = 0
    let devicesId
    let registryId
    let statesId
    let pingId
    let answered = true
    const ws = new WebSocketImpl(socketAddress(url))
    socket = ws

    const send = (message) => ws.send(JSON.stringify(message))
    const ask = (type, extra) => { const msgId = ++nextId; send({ id: msgId, type, ...extra }); return msgId }

    // Answers come back in order, so device names are known before the sensors.
    const askRegistries = () => {
      devicesId = ask('config/device_registry/list')
      registryId = ask('config/entity_registry/list')
    }

    const drop = () => {
      if (socket !== ws) return
      socket = undefined
      connected = false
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
        cancel(repeatTimer)
        ws.close()
        failure('Home Assistant rejected the access token. Paste a new one and save.')
      } else if (message.type === 'auth_ok') {
        cancel(repeatTimer)
        ask('subscribe_events', { event_type: 'state_changed' })
        ask('subscribe_events', { event_type: 'entity_registry_updated' })
        ask('subscribe_events', { event_type: 'device_registry_updated' })
        askRegistries()
        repeatTimer = schedule(repeat, REPEAT_MS)
      } else if (message.type === 'result' && message.id !== pingId) {
        if (message.success === false) {
          // Typical while Home Assistant is still starting: start over.
          if (app.debug) app.debug(`Home Assistant refused a request: ${message.error && message.error.message}`)
          ws.close()
          drop()
        } else if (message.id === devicesId) {
          devices = new Map(message.result.map((d) => [d.id, {
            name: d.name_by_user || d.name,
            manufacturer: d.manufacturer || '',
            model: d.model || '',
            version: d.sw_version || '',
            serial: d.serial_number || '',
            ids: (d.identifiers || []).map((i) => String(i[1]))
          }]))
        } else if (message.id === registryId) {
          deviceOf = new Map(message.result.map((e) => [e.entity_id, (devices.get(e.device_id) || {}).name]))
          deviceIdOf = new Map(message.result.filter((e) => e.device_id).map((e) => [e.entity_id, e.device_id]))
          platformOf = new Map(message.result.map((e) => [e.entity_id, e.platform]))
          const count = {}
          for (const e of message.result) {
            if (!DOMAINS.includes(e.entity_id.split('.')[0]) || e.disabled_by || e.entity_category === 'config') continue
            count[e.platform] = (count[e.platform] || 0) + 1
          }
          found = Object.entries(count).map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
          const before = selected
          selected = new Set(message.result
            .filter((e) => integrations.includes(e.platform) && !e.disabled_by && e.entity_category !== 'config')
            .map((e) => e.entity_id)
            .filter((entityId) => DOMAINS.includes(entityId.split('.')[0])))
          const gone = [...before].filter((entityId) => !selected.has(entityId))
          publish(gone, true)
          gone.forEach((entityId) => current.delete(entityId))
          gone.filter((entityId) => raised.has(entityId)).forEach((entityId) => clearAlarm(entityId, 'removed'))
          statesId = ask('get_states')
        } else if (message.id === statesId) {
          for (const state of message.result) {
            if (selected.has(state.entity_id)) current.set(state.entity_id, state)
          }
          connected = true
          retryMs = RETRY_FIRST_MS
          const migrated = migrate()
          if (sweep() || migrated) save(choices)
          publish([...current.keys()])
          watchAlarms([...current.keys()])
          count()
        }
      } else if (message.type === 'event') {
        const { event_type: type, data } = message.event
        if (type === 'entity_registry_updated' || type === 'device_registry_updated') {
          described.clear() // names may have changed
          askRegistries()
        } else if (selected.has(data.entity_id)) {
          if (data.new_state) {
            current.set(data.entity_id, data.new_state)
            publish([data.entity_id])
            watchAlarms([data.entity_id])
          } else {
            publish([data.entity_id], true)
            current.delete(data.entity_id)
          }
        }
      }
    }
    // Node 22 reports a failed connection as an error only, with no close.
    ws.onerror = drop
    ws.onclose = drop
    // Nor does it give up on a server that accepts and then says nothing.
    repeatTimer = schedule(() => {
      ws.close()
      drop()
    }, CONNECT_MS)
  }

  // What the sensor page shows.
  function list () {
    const sensors = [...current.entries()].map(([entityId, state]) => {
      const meta = metaFor(state, deviceOf.get(entityId))
      return {
        id: entityId,
        name: nameOf(entityId, state),
        defaultName: autoName(entityId, state),
        value: convert(entityId, state),
        unit: meta.units || '',
        send: sends(entityId),
        binary: entityId.startsWith('binary_sensor.'),
        alarm: !!(choices[entityId] && choices[entityId].alarm),
        path: pathOf(entityId),
        defaultPath: defaultPath(entityId),
        device: deviceOf.get(entityId) || '',
        deviceId: deviceIdOf.get(entityId) || '',
        lastUpdate: state.last_reported || state.last_updated || '',
        otherSource: sends(entityId) ? otherSource(pathOf(entityId)) : ''
      }
    }).sort((a, b) => a.name.localeCompare(b.name))
    // What identifies each device: the page shows it so that they can be told apart.
    const about = {}
    for (const s of sensors) {
      if (!s.deviceId) continue
      if (!about[s.deviceId]) {
        const d = devices.get(s.deviceId) || {}
        about[s.deviceId] = { manufacturer: d.manufacturer || '', model: d.model || '', version: d.version || '', serial: d.serial || '', id: (d.ids || [])[0] || '', integration: platformOf.get(s.id) || '', lastUpdate: '' }
      }
      if (s.lastUpdate > about[s.deviceId].lastUpdate) about[s.deviceId].lastUpdate = s.lastUpdate
    }
    // What was chosen for sensors Home Assistant does not have any more.
    const gone = connected
      ? Object.keys(choices).filter((entityId) => !selected.has(entityId)).map((entityId) => ({
        id: entityId,
        name: givenName(entityId) || entityId,
        alarm: !!choices[entityId].alarm,
        days: choices[entityId].gone === undefined ? 0 : Math.floor((now() - choices[entityId].gone) / 86400000)
      }))
      : []
    return { connected, sensors, devices: about, found, gone, suggestions: SUGGESTIONS }
  }

  // Applies { entity id: { send, alarm, path, name } } for the listed sensors, all or none.
  // Returns what to keep, so that only real choices are stored.
  function choose (wanted) {
    // Without the sensors there is nothing to check the choices against.
    if (!connected) throw new Error('Not connected to Home Assistant, so the sensor choices were not saved')
    const next = { ...choices }
    for (const entityId of Object.keys(wanted || {})) {
      // Forgetting what was chosen for a sensor Home Assistant no longer has.
      if (wanted[entityId] && wanted[entityId].forget === true && !selected.has(entityId)) {
        delete next[entityId]
        continue
      }
      if (!current.has(entityId)) continue
      // A page that does not know about names leaves them as they are.
      const { send = sends(entityId), path, alarm, name = givenName(entityId) } = wanted[entityId] || {}
      const chosen = {}
      if (send === true) chosen.send = true
      if (alarm === true && entityId.startsWith('binary_sensor.')) chosen.alarm = true
      const given = tidy(name).slice(0, 100)
      if (given && given !== autoName(entityId, current.get(entityId))) chosen.name = given
      const custom = String(path || '').trim()
      if (custom && custom !== defaultPath(entityId)) {
        if (custom.length > 200 || !PATH.test(custom)) throw new Error(`"${custom}" is not a Signal K path`)
        if (RESERVED.test(custom)) throw new Error(`"${custom}" is reserved for the boat's own instruments and alarms`)
        chosen.path = custom
      }
      if (Object.keys(chosen).length) next[entityId] = chosen
      else delete next[entityId]
    }
    const taken = new Map()
    for (const entityId of current.keys()) {
      const choice = next[entityId] || {}
      if (choice.send !== true) continue
      const path = choice.path || defaultPath(entityId)
      if (taken.has(path)) throw new Error(`"${path}" is chosen for two sensors`)
      taken.set(path, entityId)
    }
    const changed = [...current.keys()].filter((entityId) => {
      const choice = next[entityId] || {}
      return (choice.send === true) !== sends(entityId) || (choice.path || defaultPath(entityId)) !== pathOf(entityId)
    })
    const renamed = [...current.keys()].filter((entityId) => ((next[entityId] || {}).name || '') !== givenName(entityId))
    publish(changed, true) // empty the paths they are leaving
    choices = next
    const touched = [...new Set([...changed, ...renamed])]
    touched.forEach((entityId) => described.delete(pathOf(entityId)))
    publish(touched)
    renamed.filter((entityId) => raised.has(entityId)).forEach((entityId) => raised.set(entityId, nameOf(entityId, current.get(entityId))))
    watchAlarms([...current.keys()])
    watchOffline()
    count()
    return next
  }

  return {
    list,
    choose,
    // The file of 0.3.0 has no version: there, everything not unticked was sent.
    load (stored) {
      const { $version: version, ...rest } = stored || {}
      choices = rest
      legacy = !!stored && !version
    },
    start ({ url, token, integrations }) {
      this.stop()
      if (!WebSocketImpl) return failure('Copying sensors needs Node.js 22 or later')
      if (!token) return failure('Paste a Home Assistant access token to copy its sensors')
      const named = String(integrations || '').split(',').map((s) => s.trim()).filter(Boolean)
      // Its sensors hold Signal K data: copying them would send it round in a circle.
      skipped = named.filter((name) => LOOPING.includes(name))
      const list = named.filter((name) => !LOOPING.includes(name))
      if (!list.length) return failure('Name at least one Home Assistant integration to copy, other than the Signal K one')
      stopped = false
      retryMs = RETRY_FIRST_MS
      described.clear()
      cancel(watchTimer)
      watchTimer = schedule(watchTick, WATCH_MS)
      try {
        connect(url, token.trim(), list)
      } catch (e) {
        failure(`Cannot connect to Home Assistant: ${e.message}`)
      }
    },
    stop () {
      stopped = true
      connected = false
      cancel(retryTimer)
      cancel(repeatTimer)
      cancel(watchTimer)
      for (const entityId of [...offlineWarned]) clearOffline(entityId)
      offlineSince.clear()
      const ws = socket
      socket = undefined
      publish([...current.keys()], true)
      for (const entityId of [...raised.keys()]) clearAlarm(entityId, 'no longer watched')
      current.clear()
      selected = new Set()
      if (ws) ws.close()
    }
  }
}

module.exports.pathFor = pathFor
module.exports.convert = convert
module.exports.nameFor = nameFor
