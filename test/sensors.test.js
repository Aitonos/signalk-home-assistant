const make = require('../sensors.js')
let fail = 0
const check = (label, got, want) => { const ok = got === want; console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : '  got ' + got)); if (!ok) fail++ }

const { pathFor, convert, nameFor } = make
check('device and sensor separated', nameFor('Dehumidifier  Total energy', 'Dehumidifier '), 'Dehumidifier: Total energy')
check('name without its device kept', nameFor('Fridge', 'Probe 3'), 'Fridge')
check('name equal to the device kept', nameFor('Siren', 'Siren'), 'Siren')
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

bridge.load({ $version: 2, 'sensor.fridge': { send: true }, 'binary_sensor.smoke': { send: true } })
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
check('status', status.pop(), '2 of 2 Home Assistant sensors in Signal K')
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
// choosing sensors and paths
const b2 = make(app, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
b2.load({ $version: 2, 'sensor.fridge': { send: true }, 'binary_sensor.smoke': { send: false } })
b2.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s2 = sockets[sockets.length - 1]
s2.say({ type: 'auth_ok' })
s2.say({ type: 'result', id: s2.last('config/entity_registry/list').id, success: true, result: registry })
deltas.length = 0
s2.say({ type: 'result', id: s2.last('get_states').id, success: true, result: [state('sensor.fridge', '8', '\u00b0C', 'Fridge'), state('binary_sensor.smoke', 'off', undefined, 'Smoke')] })
check('stored choice is honoured', values(deltas[0]) + '|' + status.pop(), 'fridge=281.15|1 of 2 Home Assistant sensors in Signal K')
check('page list', b2.list().sensors.map((s) => s.name + ':' + s.send).join() + '|' + b2.list().connected, 'Fridge:true,Smoke:false|true')
const refuses = (wanted) => { try { b2.choose(wanted); return 'accepted' } catch (e) { return 'refused' } }
check('bad path refused', refuses({ 'sensor.fridge': { path: 'a b' } }), 'refused')
check('steering path refused', refuses({ 'sensor.fridge': { path: 'navigation.headingTrue' } }), 'refused')
check('same path twice refused', refuses({ 'sensor.fridge': { path: 'a.b' }, 'binary_sensor.smoke': { send: true, path: 'a.b' } }), 'refused')
check('nothing changed after refusals', deltas.length, 1)
const kept = b2.choose({ 'sensor.fridge': { send: true, path: 'environment.inside.refrigerator.temperature' }, 'binary_sensor.smoke': { send: true, path: '' }, 'sensor.unknown': { send: false } })
check('only real choices kept', JSON.stringify(kept), JSON.stringify({ 'sensor.fridge': { send: true, path: 'environment.inside.refrigerator.temperature' }, 'binary_sensor.smoke': { send: true } }))
check('old path emptied', deltas[1].values.map((v) => v.path + '=' + v.value).join(), 'sensors.homeAssistant.fridge=null')
check('new paths filled, with meta', deltas[2].values.map((v) => v.path + '=' + v.value).join() + '|' + deltas[2].meta.length,
  'environment.inside.refrigerator.temperature=281.15,sensors.homeAssistant.smoke=0|2')
b2.choose({ 'sensor.fridge': { send: false, path: 'environment.inside.refrigerator.temperature' } })
check('unticked is emptied and stays quiet', deltas.length + '|' + values(deltas[3]), '4|temperature=null')
b2.stop()

// a request refused while Home Assistant starts must not leave it stuck
const later = []
const b3 = make(app, 'x', { WebSocketImpl: Socket, schedule: (f, ms) => { later.push({ f, ms }); return later.length }, cancel: () => {} })
b3.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s3 = sockets[sockets.length - 1]
s3.say({ type: 'auth_ok' })
s3.say({ type: 'result', id: s3.last('config/entity_registry/list').id, success: false, error: { message: 'Unknown command.' } })
check('refused request: closed and retried', s3.closed + '|' + later[later.length - 1].ms, 'true|5000')
later[later.length - 1].f()
const s4 = sockets[sockets.length - 1]
s4.say({ type: 'auth_ok' })
s4.say({ type: 'result', id: s4.last('config/entity_registry/list').id, success: false, error: {} })
check('waits longer the second time', later[later.length - 1].ms, 10000)
b3.stop()

// device names come from the device registry
const b5 = make(app, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
b5.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s5 = sockets[sockets.length - 1]
s5.say({ type: 'auth_ok' })
s5.say({ type: 'result', id: s5.last('config/device_registry/list').id, success: true, result: [{ id: 'd1', name: 'Tuya name', name_by_user: 'Cooler', manufacturer: 'Acme', model: 'T1', sw_version: '1.2', identifiers: [['tuya', 'abc123']] }] })
s5.say({ type: 'result', id: s5.last('config/entity_registry/list').id, success: true, result: [{ entity_id: 'sensor.fridge', platform: 'tuya', device_id: 'd1' }] })
s5.say({ type: 'result', id: s5.last('get_states').id, success: true, result: [Object.assign(state('sensor.fridge', '8', '\u00b0C', 'Cooler Temperature'), { last_updated: '2026-12-22T09:53:08+00:00' })] })
check('name shown with the device apart', b5.list().sensors[0].name, 'Cooler: Temperature')
check('device named for the page', b5.list().sensors[0].device, 'Cooler')
check('device identified for the page', JSON.stringify(b5.list().devices.d1), JSON.stringify({ manufacturer: 'Acme', model: 'T1', version: '1.2', serial: '', id: 'abc123', integration: 'tuya', lastUpdate: '2026-12-22T09:53:08+00:00' }))
check('sensors carry the device id and the last update', b5.list().sensors[0].deviceId + '|' + b5.list().sensors[0].lastUpdate, 'd1|2026-12-22T09:53:08+00:00')
check('integrations found, with their sensors', JSON.stringify(b5.list().found), '[{"name":"tuya","count":1}]')
b5.stop()

// Node 22 gives only an error for a failed connection, and nothing at all from
// a server that never speaks
const lost = []
const b6 = make(app, 'x', { WebSocketImpl: Socket, schedule: (f, ms) => { lost.push({ f, ms }); return lost.length }, cancel: () => {} })
b6.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
let n = sockets.length
sockets[n - 1].onerror({})
check('error alone schedules a retry', lost[lost.length - 1].ms, 5000)
lost[lost.length - 1].f()
check('it connects again', sockets.length, n + 1)
check('a connection has a time limit', lost[lost.length - 1].ms, 30000)
lost[lost.length - 1].f()
check('silent server is dropped and retried', sockets[n].closed + '|' + lost[lost.length - 1].ms, 'true|10000')
b6.stop()

// alarms
const b8 = make(app, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
b8.load({ $version: 2, 'binary_sensor.smoke': { alarm: true, send: false } })
b8.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s8 = sockets[sockets.length - 1]
s8.say({ type: 'auth_ok' })
s8.say({ type: 'result', id: s8.last('config/entity_registry/list').id, success: true, result: registry })
deltas.length = 0
const alarmsSent = () => deltas.flatMap((d) => d.values).filter((v) => v.path.startsWith('notifications.')).map((v) => v.path.split('.').pop() + ':' + v.value.state)
const turn = (value) => s8.say({ type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'binary_sensor.smoke', new_state: state('binary_sensor.smoke', value, undefined, 'Smoke') } } })
s8.say({ type: 'result', id: s8.last('get_states').id, success: true, result: [state('binary_sensor.smoke', 'off', undefined, 'Smoke'), state('sensor.fridge', '8', '\u00b0C', 'Fridge')] })
check('quiet while off', alarmsSent().join(), '')
turn('on'); turn('on')
check('raised once, even if not copied', alarmsSent().join(), 'smoke:alarm')
turn('unavailable')
check('losing the sensor keeps the alarm', alarmsSent().join(), 'smoke:alarm')
turn('off')
check('cleared when it reads off', alarmsSent().join(), 'smoke:alarm,smoke:normal')
turn('on')
b8.choose({ 'binary_sensor.smoke': { send: false, alarm: false } })
check('unmarking clears it', alarmsSent().slice(-1)[0], 'smoke:normal')
check('only on/off sensors can alarm', JSON.stringify(b8.choose({ 'sensor.fridge': { alarm: true } })['sensor.fridge']), undefined)
b8.choose({ 'binary_sensor.smoke': { alarm: true } })
check('marking an active sensor raises at once', alarmsSent().slice(-1)[0], 'smoke:alarm')
b8.stop()
check('stopping clears it', alarmsSent().slice(-1)[0], 'smoke:normal')

// own names
const b9 = make(app, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
b9.load({ $version: 2, 'sensor.fridge': { name: 'Nevera', send: true }, 'binary_sensor.smoke': { send: true } })
b9.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s9 = sockets[sockets.length - 1]
s9.say({ type: 'auth_ok' })
s9.say({ type: 'result', id: s9.last('config/entity_registry/list').id, success: true, result: registry })
deltas.length = 0
s9.say({ type: 'result', id: s9.last('get_states').id, success: true, result: [state('sensor.fridge', '8', '\u00b0C', 'Fridge'), state('binary_sensor.smoke', 'off', undefined, 'Smoke')] })
const names = (d) => (d.meta || []).map((m) => m.value.displayName).join()
check('stored name is sent', names(deltas[0]), 'Nevera,Smoke')
check('page gets both names', b9.list().sensors.map((s) => s.name + '/' + s.defaultName).join(), 'Nevera/Fridge,Smoke/Smoke')
b9.choose({ 'binary_sensor.smoke': { send: true, alarm: true, name: '  Humo   salon ' } })
check('renaming sends the new name and value, nothing emptied', deltas.length + '|' + names(deltas[1]) + '|' + values(deltas[1]), '2|Humo salon|smoke=0')
s9.say({ type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'binary_sensor.smoke', new_state: state('binary_sensor.smoke', 'on', undefined, 'Smoke') } } })
check('alarm uses the given name', deltas[deltas.length - 1].values[0].value.message, 'Humo salon')
check('a page without names keeps them', b9.choose({ 'sensor.fridge': { send: true } })['sensor.fridge'].name, 'Nevera')
check('emptying goes back to the automatic name', JSON.stringify(b9.choose({ 'sensor.fridge': { name: '' } })['sensor.fridge']) + '|' + names(deltas[deltas.length - 1]), '{"send":true}|Fridge')
b9.stop()

// a sensor and a binary sensor with the same id, and choosing while offline
const b10 = make(app, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
b10.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
const s10 = sockets[sockets.length - 1]
let offline = ''
try { b10.choose({ 'sensor.door': { send: false } }) } catch (e) { offline = 'refused' }
check('choices are refused while not connected', offline, 'refused')
s10.say({ type: 'auth_ok' })
s10.say({ type: 'result', id: s10.last('config/entity_registry/list').id, success: true, result: [{ entity_id: 'sensor.door', platform: 'tuya' }, { entity_id: 'binary_sensor.door', platform: 'tuya' }] })
s10.say({ type: 'result', id: s10.last('get_states').id, success: true, result: [state('sensor.door', '1'), state('binary_sensor.door', 'off')] })
check('the two get different paths', b10.list().sensors.map((s) => s.path.split('.').pop()).sort().join(), 'door,doorBinary')
check('and their choices can be saved', JSON.stringify(b10.choose({ 'binary_sensor.door': { send: true, path: 'sensors.homeAssistant.doorBinary' } })), '{"binary_sensor.door":{"send":true}}')
b10.stop()


// ---- 0.4.0: new sensors start unticked, old choices migrate, stale ones go,
// and an alarm sensor with no reading is reported
const clock = { t: 1000000 }
const mk = (appObject, choicesStored, saved) => {
  const pending = []
  const bridgeX = make(appObject, 'x', { WebSocketImpl: Socket, schedule: (f, ms) => { pending.push({ f, ms }); return pending.length }, cancel: () => {}, now: () => clock.t, save: (c) => saved.push(JSON.parse(JSON.stringify(c))) })
  if (choicesStored !== undefined) bridgeX.load(choicesStored)
  bridgeX.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya' })
  const socket = sockets[sockets.length - 1]
  socket.say({ type: 'auth_ok' })
  const reload = (reg, states) => {
    socket.say({ type: 'result', id: socket.last('config/entity_registry/list').id, success: true, result: reg })
    socket.say({ type: 'result', id: socket.last('get_states').id, success: true, result: states })
  }
  return { bridge: bridgeX, socket, pending, reload }
}
const two = [{ entity_id: 'sensor.fridge', platform: 'tuya' }, { entity_id: 'binary_sensor.smoke', platform: 'tuya' }]
const twoStates = (smoke) => [state('sensor.fridge', '8', '°C', 'Fridge'), state('binary_sensor.smoke', smoke, undefined, 'Smoke')]

// a first run, with nothing chosen, sends nothing
deltas.length = 0
const m1 = mk(app, { $version: 2 }, [])
m1.reload(two, twoStates('off'))
check('new sensors are not sent', deltas.length + '|' + m1.bridge.list().sensors.map((s) => s.send).join(), '0|false,false')
check('but they are listed', m1.bridge.list().sensors.length, 2)
m1.bridge.stop()

// the choices of 0.3.0 had no version: whatever was not unticked stays sent
deltas.length = 0
const saved2 = []
const m2 = mk(app, { 'sensor.fridge': { name: 'Nevera' }, 'binary_sensor.smoke': { send: false }, 'sensor.old': { alarm: true, name: 'Old' } }, saved2)
m2.reload([...two, { entity_id: 'sensor.extra', platform: 'tuya' }], [...twoStates('off'), state('sensor.extra', '1')])
check('0.3.0 choices keep what was sent', m2.bridge.list().sensors.map((s) => s.id + ':' + s.send).join(), 'sensor.fridge:true,sensor.extra:true,binary_sensor.smoke:false')
check('migrated and saved once', saved2.length + '|' + JSON.stringify(saved2[0]['sensor.fridge']) + '|' + JSON.stringify(saved2[0]['sensor.extra']) + '|' + JSON.stringify(saved2[0]['binary_sensor.smoke']), '1|{"name":"Nevera","send":true}|{"send":true}|{"send":false}')
m2.bridge.stop()

// stale choices: reported at once, forgotten after a week, but never an alarm
const saved3 = []
const m3 = mk(app, { $version: 2, 'sensor.fridge': { send: true }, 'sensor.gone': { send: true, name: 'Gone' }, 'binary_sensor.alarmgone': { alarm: true, name: 'Smoke gone' } }, saved3)
m3.reload(two, twoStates('off'))
check('stale choices are listed', m3.bridge.list().gone.map((g) => g.id + ':' + g.alarm + ':' + g.days).join(), 'sensor.gone:false:0,binary_sensor.alarmgone:true:0')
clock.t += 8 * 24 * 3600 * 1000
m3.reload(two, twoStates('off'))
check('after a week the plain one is forgotten, the alarm is not', m3.bridge.list().gone.map((g) => g.id).join() + '|' + JSON.stringify(Object.keys(saved3[saved3.length - 1])), 'binary_sensor.alarmgone|["sensor.fridge","binary_sensor.alarmgone"]')
check('the alarm one is told apart', m3.bridge.list().gone[0].days, 8)
check('forgetting by hand', JSON.stringify(Object.keys(m3.bridge.choose({ 'binary_sensor.alarmgone': { forget: true } }))), '["sensor.fridge"]')
check('a sensor that is here cannot be forgotten', Object.keys(m3.bridge.choose({ 'sensor.fridge': { forget: true } })).includes('sensor.fridge'), true)
m3.bridge.stop()
clock.t -= 8 * 24 * 3600 * 1000

// an alarm sensor with no reading
const m4 = mk(app, { $version: 2, 'binary_sensor.smoke': { alarm: true, send: true } }, [])
const tickOf = () => m4.pending.filter((p) => p.ms === 45000).pop().f
deltas.length = 0
m4.reload(two, twoStates('unavailable'))
const warnings = () => deltas.flatMap((d) => d.values).filter((v) => v.path.endsWith('Offline')).map((v) => v.path.split('.').pop() + ':' + v.value.state + ':' + v.value.method.join('+'))
tickOf()()
check('quiet at first', warnings().join(), '')
clock.t += 11 * 60 * 1000
tickOf()()
check('reported after ten minutes, without a siren', warnings().join(), 'smokeOffline:warn:visual')
tickOf()()
check('reported once', warnings().length, 1)
m4.socket.say({ type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'binary_sensor.smoke', new_state: state('binary_sensor.smoke', 'off') } } })
tickOf()()
check('cleared when the readings are back', warnings().slice(-1)[0], 'smokeOffline:normal:')
m4.socket.onclose()
tickOf()()
clock.t += 11 * 60 * 1000
tickOf()()
check('a lost connection counts too', warnings().slice(-1)[0], 'smokeOffline:warn:visual')
m4.bridge.stop()
check('stopping clears it', warnings().slice(-1)[0], 'smokeOffline:normal:')

// a warning must not stay behind when the alarm is unmarked or forgotten
const m6 = mk(app, { $version: 2, 'binary_sensor.smoke': { alarm: true, send: true } }, [])
const tick6 = () => m6.pending.filter((p) => p.ms === 45000).pop().f
deltas.length = 0
m6.reload(two, twoStates('unavailable'))
tick6()()
clock.t += 11 * 60 * 1000
tick6()()
const before6 = warnings().length
m6.bridge.choose({ 'binary_sensor.smoke': { send: false, alarm: false } })
check('unmarking the alarm clears the warning', warnings().slice(-1)[0] + '|' + (warnings().length - before6), 'smokeOffline:normal:|1')
m6.bridge.choose({ 'binary_sensor.smoke': { alarm: true } })
tick6()()
clock.t += 11 * 60 * 1000
tick6()()
check('marking it again reports it again', warnings().slice(-1)[0], 'smokeOffline:warn:visual')
m6.reload([two[0]], [twoStates('off')[0]])
const before7 = warnings().length
m6.bridge.choose({ 'binary_sensor.smoke': { forget: true } })
check('forgetting the sensor clears the warning too', warnings().slice(-1)[0] + '|' + (warnings().length - before7), 'smokeOffline:normal:|1')
m6.bridge.stop()

// another source already publishes the chosen path
const withSources = Object.assign({}, app, { getSelfPath: (path) => path === 'environment.inside.fridge' ? { value: 281, $source: 'signalk-zigbee.main' } : path === 'sensors.homeAssistant.smoke' ? { value: 0, $source: 'x' } : undefined })
const m5 = mk(withSources, { $version: 2, 'sensor.fridge': { send: true, path: 'environment.inside.fridge' }, 'binary_sensor.smoke': { send: true } }, [])
m5.reload(two, twoStates('off'))
check('another source on the path is reported', m5.bridge.list().sensors.map((s) => s.id + ':' + s.otherSource).join(), 'sensor.fridge:signalk-zigbee.main,binary_sensor.smoke:')
m5.bridge.stop()

// the Signal K integration is never copied, whatever is listed
const loopStatus = []
const loopApp = Object.assign({}, app, { setPluginStatus: (s) => loopStatus.push(s), setPluginError: (s) => loopStatus.push('ERROR ' + s) })
const looping = make(loopApp, 'x', { WebSocketImpl: Socket, schedule: () => 1, cancel: () => {} })
looping.load({ $version: 2, 'sensor.fridge': { send: true } })
looping.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'tuya, signalk_ha' })
const sl = sockets[sockets.length - 1]
sl.say({ type: 'auth_ok' })
sl.say({ type: 'result', id: sl.last('config/entity_registry/list').id, success: true, result: registry })
sl.say({ type: 'result', id: sl.last('get_states').id, success: true, result: [state('sensor.fridge', '8', '\u00b0C', 'Fridge'), state('sensor.from_signalk', '1')] })
check('its sensors are not copied', looping.list().sensors.map((s) => s.id).join(), 'sensor.fridge')
check('and the status says so', loopStatus.slice(-1)[0], '1 of 1 Home Assistant sensors in Signal K (signalk_ha left out: its data would go round in a circle)')
looping.stop()
const before5 = sockets.length
looping.start({ url: 'http://{host}:8123/', token: 'T', integrations: 'signalk_ha' })
check('listed alone it is refused', sockets.length + '|' + loopStatus.slice(-1)[0], before5 + '|ERROR Name at least one Home Assistant integration to copy, other than the Signal K one')

// the real WebSocket of this Node, against a closed port
const real = []
const b7 = make({ setPluginError: () => {} }, 'x', { schedule: (f, ms) => { real.push(ms); return real.length }, cancel: () => {} })
b7.start({ url: 'http://127.0.0.1:59999/', token: 'T', integrations: 'tuya' })
setTimeout(() => {
  if (globalThis.WebSocket) check('real failed connection is retried', real.includes(5000), true)
  b7.stop()
  process.exit(fail ? 1 : 0)
}, 3000)
