// Renders the settings panel with a small stand-in for React and uses it.
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'remoteEntry.js'), 'utf8')
const states = []
let index = 0
const effects = []
let effectDone = false
const React = {
  Fragment: 'fragment',
  createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }),
  useState: (initial) => {
    const i = index++
    if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial
    return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v }]
  },
  useEffect: (f) => { if (!effectDone) effects.push(f) }
}

const sensor = (id, name, extra) => Object.assign({ id, name, defaultName: name, value: 1, unit: '', send: true, alarm: false, binary: false, path: 'sensors.homeAssistant.' + id, defaultPath: 'sensors.homeAssistant.' + id, device: '', deviceId: '', otherSource: '' }, extra)
const listed = {
  connected: true,
  suggestions: {},
  gone: [],
  sensors: [
    sensor('a', 'Probe: Temperature', { device: 'Probe', deviceId: 'dP' }),
    sensor('p', 'Probe: Humidity', { device: 'Probe', deviceId: 'dP', send: false }),
    sensor('b', 'Smoke: Smoke', { binary: true, name: 'Humo', device: 'Smoke', deviceId: 'dS' }),
    sensor('c', 'Loose', { send: false })
  ],
  devices: {
    dP: { manufacturer: 'Acme', model: 'T1', version: '1.2', serial: '', id: 'abcdef0123456789', integration: 'tuya', lastUpdate: '2026-12-22T09:53:08+00:00' },
    dS: { manufacturer: '', model: 'Smoke detector', version: '', serial: 'S-77', id: 'zz', integration: 'zha', lastUpdate: '' }
  },
  found: [{ name: 'tuya', count: 3 }, { name: 'rest', count: 50 }, { name: 'odd', count: 1 }]
}
let posted
const delays = []
const context = {
  setTimeout: (f, ms) => { delays.push(ms); return ms ? 0 : setTimeout(f, 0) },
  clearTimeout,
  fetch: async (url, options) => {
    if (options && options.method === 'POST') posted = JSON.parse(options.body)
    return { ok: true, json: async () => listed }
  }
}
vm.createContext(context)
vm.runInContext(code, context)

const walk = (node, found = []) => {
  if (node && typeof node === 'object') {
    found.push(node)
    ;(node.children || []).forEach((c) => walk(c, found))
  }
  return found
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 20))
const text = (node) => (node.children || []).map((c) => (typeof c === 'object' ? text(c) : c)).join('')

;(async () => {
  let fail = 0
  const check = (label, got, want) => { const ok = got === want; console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : '  got ' + got)); if (!ok) fail++ }
  context.signalk_home_assistant.init({ react: { 19: { get: async () => () => React } } })
  const module = await context.signalk_home_assistant.get('./PluginConfigurationPanel')
  const Panel = module().default
  const render = () => { index = 0; return walk(Panel({ configuration: { sensors: true, url: 'http://{host}:8123/', integrations: 'tuya' }, save: async () => {} })) }
  render()
  effects.forEach((f) => f())
  effectDone = true
  await wait()
  const byLabel = (tree, label) => tree.find((n) => n.props['aria-label'] === label)
  const labelFor = (tree, id) => text(tree.find((n) => n.props.htmlFor === id))
  const button = (label) => render().find((n) => n.type === 'button' && text(n) === label)
  const type = (label, value) => byLabel(render(), label).props.onChange({ target: { value } })
  const value = (label) => byLabel(render(), label).props.value
  const name = 'name of Probe: Temperature'
  const pathLabel = 'Signal K path of Probe: Temperature'

  check('the list follows Home Assistant every ten seconds', delays.includes(10000), true)
  check('three blocks, lettered', render().filter((n) => n.type === 'h5').map((n) => text(n).replace(/^[\u25b8\u25be]/, '')).join('|'), 'A. Shortcut|B. Sensors|C. List of sensors')
  check('field names are in bold', render().find((n) => n.props.htmlFor === 'ha-url').props.className, 'form-label fw-bold')
  check('devices are numbered in the order shown', render().filter((n) => n.props.id && n.props.id.startsWith('ha-device-')).map((n) => n.props.id).join(), 'ha-device-dP,ha-device-dS,ha-device-none')
  check('the number is part of the label', labelFor(render(), 'ha-device-dP') + '|' + labelFor(render(), 'ha-device-dS') + '|' + labelFor(render(), 'ha-device-none'), '1. Probe|2. Smoke|3. Other sensors')
  check('a device shows how many of its sensors are sent', render().some((n) => n.type === 'span' && text(n) === '1 of 2 sent'), true)
  check('a device that has something sent is in bold', render().find((n) => n.props.htmlFor === 'ha-device-dP').props.className + '|' + render().find((n) => n.props.htmlFor === 'ha-device-none').props.className, 'form-check-label fw-bold|form-check-label')
  check('devices start folded', render().some((n) => n.props.id === 'ha-send-a'), false)
  check('the last update is shown', render().some((n) => n.type === 'span' && /^Last update: /.test(text(n)) && !/none/.test(text(n))), true)
  check('a device without update says none', render().some((n) => n.type === 'span' && text(n) === 'Last update: none'), true)
  render().find((n) => n.props['aria-label'] === 'Unfold 1. Probe').props.onClick()
  check('unfolding shows its sensors', render().some((n) => n.props.id === 'ha-send-a'), true)
  check('and what identifies it', render().some((n) => n.type === 'div' && n.props.className === 'small text-secondary ps-4 py-1' && text(n).startsWith('tuya \u00b7 Acme T1 \u00b7 ID abcdef012345\u2026 \u00b7 version 1.2')), true)
  check('with a link to its page in Home Assistant', render().find((n) => n.type === 'a').props.href, 'http://localhost:8123/config/devices/device/dP')
  check('the path is shown for what is sent', render().some((n) => n.props.className === 'small text-secondary ps-4' && text(n) === 'sensors.homeAssistant.a'), true)
  render().find((n) => n.props['aria-label'] === 'Unfold 2. Smoke').props.onClick()
  check('the alarm box says what it does', labelFor(render(), 'ha-alarm-b'), 'Also raise an alarm when it turns on')
  render().find((n) => n.props['aria-label'] === 'Fold 2. Smoke').props.onClick()
  render().find((n) => n.props['aria-label'] === 'Fold 1. Probe').props.onClick()
  check('folding hides them again', render().some((n) => n.props.id === 'ha-send-a'), false)
  render().find((n) => n.props.id === 'ha-device-dP').props.onChange()
  check('a device ticks all its sensors at once, folded or not', render().find((n) => n.props['aria-label'] === 'Unfold 1. Probe') !== undefined, true)
  render().find((n) => n.props['aria-label'] === 'Unfold 1. Probe').props.onClick()
  check('they are ticked', render().find((n) => n.props.id === 'ha-send-p').props.checked, true)
  render().find((n) => n.props.id === 'ha-device-dP').props.onChange()
  check('and unticks them', render().find((n) => n.props.id === 'ha-send-a').props.checked + '|' + render().find((n) => n.props.id === 'ha-send-p').props.checked, 'false|false')
  render().find((n) => n.props.id === 'ha-send-a').props.onChange({ target: { checked: true } })
  // a filter unfolds what it finds
  render().find((n) => n.props.type === 'search').props.onChange({ target: { value: 'smoke' } })
  check('a filter unfolds the devices it finds', render().some((n) => n.props.id === 'ha-send-b') + '|' + render().some((n) => n.props.id === 'ha-send-a'), 'true|false')
  render().find((n) => n.props.type === 'search').props.onChange({ target: { value: '' } })
  // sections fold
  render().find((n) => n.props['aria-label'] === 'Fold C. List of sensors').props.onClick()
  check('a section folds', render().some((n) => n.props.type === 'search'), false)
  render().find((n) => n.props['aria-label'] === 'Unfold C. List of sensors').props.onClick()
  // integrations found
  check('the integrations are folded, with what is ticked', render().some((n) => n.type === 'span' && text(n) === 'tuya') + '|' + render().some((n) => n.props.id === 'ha-int-tuya'), 'true|false')
  render().find((n) => n.props['aria-label'] === 'Unfold integrations to copy').props.onClick()
  check('unfolded, they are in groups', render().filter((n) => n.props.className === 'fw-bold small').map((n) => text(n)).join('|'), 'Devices|Others: check what they are before ticking|Fed by Signal K: cannot be ticked, the data would go round in a circle')
  check('each has its sensors and what it is', labelFor(render(), 'ha-int-tuya') + '|' + labelFor(render(), 'ha-int-odd') + '|' + labelFor(render(), 'ha-int-rest'), 'tuya (3): Tuya devices|odd (1)|rest (50): sensors read from a web address, which is how Signal K data comes in')
  check('a ticked one is ticked', render().find((n) => n.props.id === 'ha-int-tuya').props.checked, true)
  check('one fed by Signal K cannot be ticked', render().find((n) => n.props.id === 'ha-int-rest').props.disabled, true)
  render().find((n) => n.props.id === 'ha-int-odd').props.onChange()
  check('ticking adds it to the setting', render().find((n) => n.props.id === 'ha-int-odd').props.checked, true)
  render().find((n) => n.props.id === 'ha-int-tuya').props.onChange()
  render().find((n) => n.props.id === 'ha-int-odd').props.onChange()
  check('unticking takes it off', render().find((n) => n.props.id === 'ha-int-tuya').props.checked + '|' + render().find((n) => n.props.id === 'ha-int-odd').props.checked, 'false|false')
  render().find((n) => n.props.id === 'ha-int-tuya').props.onChange()
  check('and ticking it again puts it back', render().find((n) => n.props.id === 'ha-int-tuya').props.checked, true)
  render().find((n) => n.props['aria-label'] === 'Fold integrations to copy').props.onClick()

  // Edit opens the boxes
  render().find((n) => n.type === 'button' && text(n) === 'Edit').props.onClick()
  check('Edit opens the boxes', value(name), 'Probe: Temperature')
  check('path box starts filled', value(pathLabel), 'sensors.homeAssistant.a')
  check('nothing to undo yet', byLabel(render(), 'Default ' + name).props.disabled + '|' + byLabel(render(), 'Default ' + pathLabel).props.disabled, 'true|true')
  type(name, '')
  check('the box can be emptied without refilling', value(name), '')
  type(name, 'Nevera')
  check('typing shows at once', labelFor(render(), 'ha-send-a'), 'Nevera')
  type(pathLabel, 'environment.inside.refrigerator.temperature')
  byLabel(render(), 'Default ' + pathLabel).props.onClick()
  check('reset puts the default path back', value(pathLabel), 'sensors.homeAssistant.a')
  check('select all is offered while some are off', labelFor(render(), 'ha-all'), 'Select all')
  render().find((n) => n.props.id === 'ha-all').props.onChange()
  render().find((n) => n.props['aria-label'] === 'Unfold 3. Other sensors').props.onClick()
  check('select all ticks the rest', render().find((n) => n.props.id === 'ha-send-c').props.checked, true)
  check('and then offers to deselect', labelFor(render(), 'ha-all'), 'Deselect all')
  render().find((n) => n.props.id === 'ha-all').props.onChange()
  check('deselect all unticks', render().find((n) => n.props.id === 'ha-send-a').props.checked, false)
  check('the typed name survives it', value(name), 'Nevera')
  await button('Save').props.onClick()
  check('save sends the texts', posted.choices.a.name + '|' + posted.choices.b.name + '|' + posted.choices.a.path + '|' + posted.choices.a.send, 'Nevera|Humo|sensors.homeAssistant.a|false')

  // other source, gone sensors and an empty list
  listed.sensors[0].otherSource = 'signalk-zigbee.main'
  listed.sensors[0].send = true
  listed.gone = [{ id: 'sensor.old', name: 'Old', alarm: false, days: 3 }, { id: 'binary_sensor.smokegone', name: 'Smoke gone', alarm: true, days: 0 }]
  await wait()
  index = 0
  states.length = 0
  effects.length = 0
  effectDone = false
  const Fresh = (await context.signalk_home_assistant.get('./PluginConfigurationPanel'))().default
  const draw = () => { index = 0; return walk(Fresh({ configuration: { sensors: true, url: 'http://{host}:8123/', integrations: 'tuya' }, save: async () => {} })) }
  draw()
  effects.forEach((f) => f())
  effectDone = true
  await wait()
  draw().find((n) => n.props['aria-label'] === 'Unfold 1. Probe').props.onClick()
  check('a path another source publishes is flagged', draw().some((n) => /Another source \(signalk-zigbee\.main\)/.test(text(n)) && n.type === 'div'), true)
  check('gone sensors are listed', draw().filter((n) => n.type === 'span' && (text(n) === 'Old' || text(n) === 'Smoke gone')).length, 2)
  check('and how long they have been missing', draw().filter((n) => n.type === 'span' && /^missing /.test(text(n))).map((n) => text(n)).join('|'), 'missing for 3 days|missing since today')
  check('a gone alarm says nothing is watching it', draw().some((n) => n.type === 'span' && /nothing is watching/.test(text(n))), true)
  draw().filter((n) => n.type === 'button' && text(n) === 'Forget')[0].props.onClick()
  await wait()
  check('Forget asks the plugin to forget it', JSON.stringify(posted), '{"choices":{"sensor.old":{"forget":true}}}')

  listed.sensors = []
  listed.gone = []
  await wait()
  states.length = 0
  effects.length = 0
  effectDone = false
  draw()
  effects.forEach((f) => f())
  effectDone = true
  await wait()
  check('nothing left to copy says so', draw().some((n) => n.type === 'p' && /nothing to copy/.test(text(n))), true)
  process.exit(fail ? 1 : 0)
})()
