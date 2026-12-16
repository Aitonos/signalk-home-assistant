const make = require('../sensors.js')
let fail = 0
const check = (label, got, want) => { const ok = got === want; console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : '  got ' + got)); if (!ok) fail++ }

const { pathFor, convert } = make
check('path', pathFor('sensor.temperatura_nevera_temperatura'), 'sensors.homeAssistant.temperaturaNeveraTemperatura')
const st = (state, unit) => ({ state, attributes: unit ? { unit_of_measurement: unit } : {} })
check('celsius to kelvin', convert('sensor.a', st('8.4', '°C')), 281.55)
check('percent to ratio', convert('sensor.a', st('55', '%')), 0.55)
check('unit kept as it is', convert('sensor.a', st('224', 'V')), 224)
check('text stays text', convert('sensor.a', st('low')), 'low')
check('unavailable is null', convert('sensor.a', st('unavailable', '°C')), null)
check('binary on', convert('binary_sensor.a', st('on')), 1)
check('binary off', convert('binary_sensor.a', st('off')), 0)

const sockets = []
const timers = []
class Socket {
  constructor (url) { this.url = url; this.sent = []; this.closed = false; sockets.push(this) }
  send (text) { this.sent.push(JSON.parse(text)) }
  close () { this.closed = true }
  say (message) { this.onmessage({ data: JSON.stringify(message) }) }
  last (type) { return this.sent.filter((m) => m.type === type).pop() }
}
const deltas = []
const status = []
const errors = []
const app = {
  handleMessage: (id, d) => deltas.push(d.updates[0]),
  setPluginStatus: (s) => status.push(s),
  setPluginError: (s) => errors.push(s)
}
const bridge = make(app, 'x', { WebSocketImpl: Socket, schedule: (f, ms) => { timers.push({ f, ms }); return timers.length }, cancel: () => {} })
const values = (d) => d.values.map((v) => v.path.split('.').pop() + '=' + v.value).join()
const registry = [
  { entity_id: 'sensor.fridge', platform: 'tuya' },
  { entity_id: 'binary_sensor.smoke', platform: 'tuya' },
  { entity_id: 'sensor.from_signalk', platform: 'signalk_ha' },
  { entity_id: 'sensor.off', platform: 'tuya', disabled_by: 'user' },
  { entity_id: 'sensor.setting', platform: 'tuya', entity_category: 'config' },
  { entity_id: 'switch.plug', platform: 'tuya' }
]
const state = (entityId, value, unit, name) => ({ entity_id: entityId, state: value, attributes: { unit_of_measurement: unit, friendly_name: name } })

bridge.start({ url: 'http://{host}:8123/', token: '', integrations: 'tuya' })
check('no token, no connection', sockets.length, 0)
bridge.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya, zha' })
const ws = sockets[0]
check('socket address', ws.url, 'ws://localhost:8123/api/websocket')
ws.say({ type: 'auth_required' })
check('sends the token', ws.sent[0].access_token, 'T')
ws.say({ type: 'auth_ok' })
ws.say({ type: 'result', id: ws.last('config/entity_registry/list').id, success: true, result: registry })
ws.say({
  type: 'result',
  id: ws.last('get_states').id,
  success: true,
  result: [state('sensor.fridge', '8', '°C', 'Fridge'), state('binary_sensor.smoke', 'off'), state('sensor.from_signalk', '1'), state('sensor.off', '1'), state('switch.plug', 'on')]
})
check('only the chosen sensors', values(deltas[0]), 'fridge=281.15,smoke=0')
check('names and units sent', JSON.stringify(deltas[0].meta[0].value), JSON.stringify({ displayName: 'Fridge', units: 'K' }))
check('status', status.pop(), '2 Home Assistant sensors in Signal K')
ws.say({ type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'sensor.fridge', new_state: state('sensor.fridge', '9', '°C') } } })
check('change published, meta once', values(deltas[1]) + '|' + deltas[1].meta, 'fridge=282.15|undefined')
ws.say({ type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'sensor.from_signalk', new_state: state('sensor.from_signalk', '2') } } })
check('others ignored', deltas.length, 2)

timers[timers.length - 1].f()
check('repeats while connected', values(deltas[2]), 'fridge=282.15,smoke=0')
timers[timers.length - 1].f() // the ping was never answered
check('silent connection is dropped and cleared', ws.closed + '|' + values(deltas[deltas.length - 1]), 'true|fridge=null,smoke=null')
check('retries', timers[timers.length - 1].ms, 5000)
timers[timers.length - 1].f()
check('new connection', sockets.length, 2)
sockets[1].say({ type: 'auth_invalid' })
const before = timers.length
sockets[1].onclose()
check('bad token is not retried', timers.length, before)

bridge.start({ url: 'https://ha.example:8123/', token: 'T', integrations: 'tuya' })
check('secure address', sockets[2].url, 'wss://ha.example:8123/api/websocket')
sockets[2].say({ type: 'auth_ok' })
sockets[2].say({ type: 'result', id: sockets[2].last('config/entity_registry/list').id, success: true, result: registry })
sockets[2].say({ type: 'result', id: sockets[2].last('get_states').id, success: true, result: [state('sensor.fridge', '8', '°C')] })
bridge.stop()
check('stopping clears the values', values(deltas[deltas.length - 1]) + '|' + sockets[2].closed, 'fridge=null|true')
process.exit(fail ? 1 : 0)
