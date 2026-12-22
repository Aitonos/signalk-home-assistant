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

const sensor = (id, name, extra) => Object.assign({ id, name, defaultName: name, value: 1, unit: '', send: true, alarm: false, binary: false, path: 'sensors.homeAssistant.' + id, defaultPath: 'sensors.homeAssistant.' + id, device: '', otherSource: '' }, extra)
const listed = {
  connected: true,
  suggestions: {},
  gone: [],
  sensors: [
    sensor('a', 'Probe: Temperature', { device: 'Probe' }),
    sensor('p', 'Probe: Humidity', { device: 'Probe', send: false }),
    sensor('b', 'Smoke: Smoke', { binary: true, name: 'Humo', device: 'Smoke' }),
    sensor('c', 'Loose', { send: false })
  ]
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
  const render = () => { index = 0; return walk(Panel({ configuration: { sensors: true }, save: async () => {} })) }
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
  check('sensors are grouped by device', render().filter((n) => n.props.id && n.props.id.startsWith('ha-device-')).map((n) => n.props.id).join(), 'ha-device-Probe,ha-device-Smoke,ha-device-')
  check('a device shows how many of its sensors are sent', labelFor(render(), 'ha-device-Probe'), 'Probe (1 of 2)')
  check('sensors without a device are together', labelFor(render(), 'ha-device-'), 'Other sensors (0 of 1)')
  check('the name and path boxes are folded away', byLabel(render(), 'name of Probe: Temperature'), undefined)
  check('the path is shown for what is sent', render().some((n) => n.props.className === 'small text-secondary ps-4' && text(n) === 'sensors.homeAssistant.a'), true)
  render().find((n) => n.props.id === 'ha-device-Probe').props.onChange()
  check('a device ticks all its sensors at once', render().find((n) => n.props.id === 'ha-send-p').props.checked, true)
  render().find((n) => n.props.id === 'ha-device-Probe').props.onChange()
  check('and unticks them', render().find((n) => n.props.id === 'ha-send-a').props.checked + '|' + render().find((n) => n.props.id === 'ha-send-p').props.checked, 'false|false')
  render().find((n) => n.props.id === 'ha-send-a').props.onChange({ target: { checked: true } })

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
  const draw = () => { index = 0; return walk(Fresh({ configuration: { sensors: true }, save: async () => {} })) }
  draw()
  effects.forEach((f) => f())
  effectDone = true
  await wait()
  check('a path another source publishes is flagged', draw().some((n) => /Another source \(signalk-zigbee\.main\)/.test(text(n)) && n.type === 'div'), true)
  check('gone sensors are listed', draw().filter((n) => n.type === 'span' && (text(n) === 'Old' || text(n) === 'Smoke gone')).length, 2)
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
