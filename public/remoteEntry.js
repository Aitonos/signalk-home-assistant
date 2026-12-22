// Plugin Config panel of signalk-home-assistant. The Signal K admin loads this
// file and asks for './PluginConfigurationPanel'. It is written by hand, without
// a build step, and uses the admin's own React and styles.
var signalk_home_assistant = (function () { // eslint-disable-line no-unused-vars, camelcase
  var API = '/plugins/signalk-home-assistant/sensors'
  // What an integration is, for the ones people are likely to have. "signalk"
  // ones bring Signal K data into Home Assistant: copying them would send the
  // data round in a circle.
  var KNOWN = {
    tuya: ['device', 'Tuya devices'],
    zha: ['device', 'Zigbee devices run by Home Assistant'],
    esphome: ['device', 'ESPHome devices'],
    mqtt: ['device', 'devices that report over MQTT'],
    shelly: ['device', 'Shelly devices'],
    zwave_js: ['device', 'Z-Wave devices'],
    matter: ['device', 'Matter devices'],
    signalk_ha: ['signalk', 'the Signal K integration: it brings Signal K data into Home Assistant'],
    rest: ['signalk', 'sensors read from a web address, which is how Signal K data comes in'],
    template: ['signalk', 'sensors that Home Assistant calculates, often from Signal K data'],
    sun: ['other', 'sunrise and sunset times'],
    backup: ['other', 'Home Assistant backups'],
    history_stats: ['other', 'statistics that Home Assistant calculates from history'],
    mobile_app: ['other', 'the Home Assistant phone app']
  }
  var shared

  function makePanel (React) {
    var h = React.createElement

    function readable (s) {
      if (s.value === null) return 'no value'
      if (s.binary) return s.value ? 'on' : 'off'
      if (s.unit === 'K') return (s.value - 273.15).toFixed(1) + ' °C'
      if (s.unit === 'ratio') return Math.round(s.value * 100) + ' %'
      return (s.value + ' ' + s.unit).trim()
    }

    async function call (options) {
      var response = await fetch(API, Object.assign({ credentials: 'same-origin' }, options))
      var body = await response.json().catch(function () { return {} })
      if (!response.ok) throw new Error(body.error || 'Signal K answered ' + response.status + '. Is the plugin enabled?')
      return body
    }

    return function PluginConfigurationPanel (props) {
      var [settings, setSettings] = React.useState(function () {
        return Object.assign({ url: 'http://{host}:8123/', page: '', newWindow: false, watchdog: false, watchdogMinutes: 5, sensors: false, token: '', integrations: 'tuya, zha' }, props.configuration)
      })
      var [data, setData] = React.useState(null)
      var [choices, setChoices] = React.useState({}) // only what was edited
      var [changed, setChanged] = React.useState(false) // settings edited
      var [filter, setFilter] = React.useState('')
      var [message, setMessage] = React.useState({ text: '' })
      var [reload, setReload] = React.useState(0)
      var [open, setOpen] = React.useState({}) // sensors whose name and path boxes are shown
      var [openDevice, setOpenDevice] = React.useState({}) // devices that are unfolded
      var [closed, setClosed] = React.useState({}) // sections that are folded
      var [openIntegrations, setOpenIntegrations] = React.useState(false)

      var copying = !!(props.configuration && props.configuration.sensors)

      // Right after saving, the plugin needs a moment to reach Home Assistant.
      React.useEffect(function () {
        var stopped = false
        var timer
        var tries = 0
        var load = function () {
          call().then(function (body) {
            if (stopped) return
            setData(body)
            if (!copying) return
            // Just after saving, Home Assistant may take a moment; then the list
            // follows what Home Assistant has, every ten seconds.
            timer = setTimeout(load, !body.connected && ++tries < 10 ? 3000 : 10000)
          }, function (e) {
            if (stopped) return
            setMessage({ text: e.message, bad: true })
            if (copying) timer = setTimeout(load, 10000)
          })
        }
        timer = setTimeout(load, reload ? 1500 : 0)
        return function () { stopped = true; clearTimeout(timer) }
      }, [reload, copying])

      var set = function (key, value) {
        setSettings(function (before) { return Object.assign({}, before, { [key]: value }) })
        setChanged(true)
      }

      // The boxes hold the whole text, so it can be edited. The plugin stores
      // nothing for a name or path that is empty or left at its default.
      var asStored = function (s) {
        return { send: s.send, alarm: s.alarm, name: s.name, path: s.path }
      }

      var choose = function (sensor, key, value) {
        setChoices(function (before) {
          var now = before[sensor.id] || asStored(sensor)
          return Object.assign({}, before, { [sensor.id]: Object.assign({}, now, { [key]: value }) })
        })
      }

      var save = async function () {
        setMessage({ text: 'Saving…' })
        try {
          var refused
          if (Object.keys(choices).length) {
            try {
              var body = await call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choices }) })
              setData(body)
              setChoices({})
            } catch (e) {
              refused = e // the settings are still saved: they may be the cure
            }
          }
          if (changed) {
            await props.save(settings)
            setChanged(false)
            setReload(function (n) { return n + 1 })
          }
          if (refused) throw refused
          setMessage({ text: 'Saved.' })
        } catch (e) {
          setMessage({ text: e.message, bad: true })
        }
      }

      var forget = async function (id) {
        try {
          setData(await call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choices: { [id]: { forget: true } } }) }))
        } catch (e) {
          setMessage({ text: e.message, bad: true })
        }
      }

      var field = function (key, label, help, extra) {
        return h('div', { className: 'mb-3' },
          h('label', { className: 'form-label fw-bold', htmlFor: 'ha-' + key }, label),
          h('input', Object.assign({ id: 'ha-' + key, className: 'form-control', type: 'text', value: settings[key], onChange: function (e) { set(key, extra && extra.type === 'number' ? Number(e.target.value) : e.target.value) } }, extra)),
          help && h('div', { className: 'form-text' }, help))
      }

      var tick = function (key, label, help) {
        return h('div', { className: 'form-check mb-3' },
          h('input', { id: 'ha-' + key, className: 'form-check-input', type: 'checkbox', checked: !!settings[key], onChange: function (e) { set(key, e.target.checked) } }),
          h('label', { className: 'form-check-label fw-bold', htmlFor: 'ha-' + key }, label),
          help && h('div', { className: 'form-text' }, help))
      }

      // A text box with a button that puts its default text back.
      var box = function (s, key, standard, disabled, extra) {
        var now = choices[s.id] || asStored(s)
        var what = key === 'name' ? 'name' : 'Signal K path'
        return h('div', { className: 'input-group input-group-sm mt-1' },
          h('input', Object.assign({ className: 'form-control', type: 'text', 'aria-label': what + ' of ' + s.defaultName, title: what, value: now[key], placeholder: standard, disabled: disabled, onChange: function (e) { choose(s, key, e.target.value) } }, extra)),
          h('button', { type: 'button', className: 'btn btn-outline-secondary', 'aria-label': 'Default ' + what + ' of ' + s.defaultName, title: 'Back to the default ' + what, disabled: disabled || now[key] === standard, onClick: function () { choose(s, key, standard) } }, '↺'))
      }

      var isSent = function (s) { return choices[s.id] ? choices[s.id].send : s.send }

      // A tick box that can also show "some of them".
      var group = function (id, label, count, sentCount, onChange, bold) {
        var all = count > 0 && sentCount === count
        return h('div', { className: 'form-check mb-0' },
          h('input', { id: id, className: 'form-check-input', type: 'checkbox', checked: all, disabled: !count, ref: function (el) { if (el) el.indeterminate = sentCount > 0 && !all }, onChange: function () { onChange(!all) } }),
          h('label', { className: 'form-check-label' + (bold ? ' fw-bold' : ''), htmlFor: id }, label))
      }

      // A block that folds. The arrow button says whether it is open.
      var arrow = function (isOpen, label, onClick) {
        return h('button', { type: 'button', className: 'btn btn-sm btn-link p-0 text-decoration-none', 'aria-expanded': isOpen, 'aria-label': (isOpen ? 'Fold ' : 'Unfold ') + label, onClick: onClick }, isOpen ? '▾' : '▸')
      }

      var section = function (key, title, body) {
        var isOpen = !closed[key]
        return h('div', { key: key, className: 'border-top pt-2 mt-3' },
          h('h5', { className: 'd-flex align-items-baseline gap-2' },
            arrow(isOpen, title, function () { setClosed(function (before) { return Object.assign({}, before, { [key]: isOpen }) }) }),
            title),
          isOpen && body)
      }

      // The page of this device in Home Assistant: rename, disable or delete it there.
      var haBase = function () {
        var host = typeof window !== 'undefined' && window.location ? window.location.hostname : 'localhost'
        return String(settings.url || '').replace('{host}', host).replace(/\/+$/, '')
      }

      var when = function (iso) {
        var date = new Date(iso)
        if (!iso || isNaN(date.getTime())) return 'none'
        return date.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      }

      var row = function (s) {
        var now = choices[s.id] || asStored(s)
        var editing = !!open[s.id]
        return h('div', { key: s.id, className: 'py-1 ps-4' },
          h('div', { className: 'd-flex flex-wrap align-items-baseline gap-2' },
            h('div', { className: 'form-check mb-0' },
              h('input', { id: 'ha-send-' + s.id, className: 'form-check-input', type: 'checkbox', checked: now.send, onChange: function (e) { choose(s, 'send', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-send-' + s.id }, now.name || s.defaultName)),
            s.binary && h('div', { className: 'form-check mb-0' },
              h('input', { id: 'ha-alarm-' + s.id, className: 'form-check-input', type: 'checkbox', checked: !!now.alarm, onChange: function (e) { choose(s, 'alarm', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-alarm-' + s.id }, 'Also raise an alarm when it turns on')),
            h('span', { className: 'ms-auto text-secondary text-nowrap' }, readable(s)),
            h('button', { type: 'button', className: 'btn btn-sm btn-link py-0', 'aria-expanded': editing, onClick: function () { setOpen(function (before) { return Object.assign({}, before, { [s.id]: !before[s.id] }) }) } }, editing ? 'Done' : 'Edit')),
          now.send && h('div', { className: 'small text-secondary ps-4' }, now.path || s.defaultPath),
          now.send && s.otherSource && h('div', { className: 'small text-warning-emphasis ps-4' }, 'Another source (' + s.otherSource + ') already publishes this path.'),
          editing && h('div', { className: 'row g-1 ps-4' },
            h('div', { className: 'col-sm-5' }, box(s, 'name', s.defaultName, !now.send && !now.alarm, { maxLength: 100 })),
            h('div', { className: 'col-sm-7' }, box(s, 'path', s.defaultPath, !now.send, { spellCheck: false, autoCapitalize: 'off', list: data.suggestions[s.unit] ? 'ha-paths-' + s.unit : undefined }))))
      }

      // One numbered block per Home Assistant device, so that what a device offers is chosen together.
      var deviceBlock = function (key, name, sensors, number) {
        var info = (data.devices || {})[key] || {}
        var on = sensors.filter(isSent).length
        var isOpen = !!filter || !!openDevice[key || 'none']
        var label = number + '. ' + (name || 'Other sensors')
        var facts = [info.integration, [info.manufacturer, info.model].filter(Boolean).join(' '), info.id && 'ID ' + (info.id.length > 12 ? info.id.slice(0, 12) + '…' : info.id), info.serial && 'serial ' + info.serial, info.version && 'version ' + info.version].filter(Boolean).join(' · ')
        return h('div', { key: key || 'none', className: 'border-bottom py-2' },
          h('div', { className: 'd-flex flex-wrap align-items-baseline gap-2' },
            arrow(isOpen, label, function () { setOpenDevice(function (before) { return Object.assign({}, before, { [key || 'none']: !isOpen }) }) }),
            group('ha-device-' + (key || 'none'), label, sensors.length, on, function (value) { sensors.forEach(function (s) { choose(s, 'send', value) }) }, on > 0),
            h('span', { className: 'text-secondary small' }, on + ' of ' + sensors.length + ' sent'),
            info.lastUpdate !== undefined && h('span', { className: 'text-secondary small ms-auto', title: 'When Home Assistant last updated a value of this device. It is not always the last time the device spoke.' }, 'Last update: ' + when(info.lastUpdate))),
          isOpen && h('div', null,
            (facts || key) && h('div', { className: 'small text-secondary ps-4 py-1' }, facts, facts && key ? ' · ' : '',
              key && h('a', { href: haBase() + '/config/devices/device/' + key, target: '_blank', rel: 'noopener' }, 'Open in Home Assistant')),
            sensors.map(row)))
      }

      var goneList = function () {
        if (!data.gone || !data.gone.length) return null
        return h('div', { className: 'mt-3' },
          h('h6', null, 'No longer in Home Assistant'),
          h('p', { className: 'form-text' }, 'Home Assistant no longer has these sensors: they were removed, disabled, or belong to an integration that is not ticked. Your choices for them are forgotten after a week, except for alarms.'),
          data.gone.map(function (g) {
            return h('div', { key: g.id, className: 'd-flex align-items-baseline gap-2 py-1' },
              h('span', null, g.name),
              g.alarm && h('span', { className: 'text-danger' }, 'Alarm sensor: nothing is watching it.'),
              h('span', { className: 'text-secondary' }, g.days ? 'missing for ' + g.days + (g.days === 1 ? ' day' : ' days') : 'missing since today'),
              h('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary ms-auto', onClick: function () { forget(g.id) } }, 'Forget'))
          }))
      }

      // The integrations Home Assistant has sensors from, to tick. They are in
      // groups, and the ones that bring Signal K data back cannot be ticked.
      var found = function () {
        if (!data || !data.found || !data.found.length) return null
        var listed = String(settings.integrations || '').split(',').map(function (s) { return s.trim() }).filter(Boolean)
        var flip = function (name) {
          set('integrations', (listed.includes(name) ? listed.filter(function (n) { return n !== name }) : listed.concat(name)).join(', '))
        }
        var kindOf = function (name) { return KNOWN[name] ? KNOWN[name][0] : 'other' }
        var items = data.found.slice()
        listed.forEach(function (name) { if (!items.some(function (f) { return f.name === name })) items.push({ name: name, count: 0 }) })
        var groups = [
          ['device', 'Devices'],
          ['other', 'Others: check what they are before ticking'],
          ['signalk', 'Fed by Signal K: cannot be ticked, the data would go round in a circle']
        ]
        var isOpen = !!openIntegrations
        return h('div', { className: 'mb-3' },
          h('div', { className: 'form-label fw-bold' }, 'Integrations to copy'),
          h('div', { className: 'd-flex align-items-baseline gap-2' },
            arrow(isOpen, 'integrations to copy', function () { setOpenIntegrations(!isOpen) }),
            h('span', null, listed.length ? listed.join(', ') : 'none'),
            h('button', { type: 'button', className: 'btn btn-sm btn-link py-0', onClick: function () { setOpenIntegrations(!isOpen) } }, isOpen ? 'Done' : 'Change')),
          !isOpen && h('div', { className: 'form-text' }, 'Which Home Assistant integrations bring sensors into Signal K.'),
          isOpen && h('div', { className: 'ps-4' },
            h('div', { className: 'form-text' }, 'Tick the integrations whose sensors you want in Signal K. The number is their sensors in Home Assistant.'),
            groups.map(function (g) {
              var inGroup = items.filter(function (f) { return kindOf(f.name) === g[0] })
              if (!inGroup.length) return null
              return h('div', { key: g[0], className: 'mt-2' },
                h('div', { className: 'fw-bold small' }, g[1]),
                inGroup.map(function (f) {
                  var blocked = g[0] === 'signalk'
                  return h('div', { key: f.name, className: 'form-check mb-0' },
                    h('input', { id: 'ha-int-' + f.name, className: 'form-check-input', type: 'checkbox', checked: listed.includes(f.name), disabled: blocked && !listed.includes(f.name), onChange: function () { flip(f.name) } }),
                    h('label', { className: 'form-check-label', htmlFor: 'ha-int-' + f.name }, f.name + (f.count ? ' (' + f.count + ')' : ' (not found in Home Assistant)'),
                      KNOWN[f.name] && h('span', { className: 'text-secondary' }, ': ' + KNOWN[f.name][1])))
                }))
            })))
      }

      var sensorList = function () {
        if (!copying) return h('p', { className: 'text-secondary' }, 'Tick “Copy Home Assistant sensors into Signal K” in B, paste a token and press Save to see the sensors here.')
        if (!data) return h('p', null, 'Loading…')
        if (!data.connected) {
          return h('p', { className: 'text-danger' }, 'Not connected to Home Assistant yet. ',
            h('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', onClick: function () { setReload(function (n) { return n + 1 }) } }, 'Try again'))
        }
        if (!data.sensors.length) {
          return h(React.Fragment, null,
            h('p', null, 'Home Assistant has no sensors left from these integrations, so there is nothing to copy. When you no longer need this, untick “Copy Home Assistant sensors into Signal K” in B and save.'),
            goneList())
        }
        var words = filter.toLowerCase()
        var sent = data.sensors.filter(isSent).length
        var shown = data.sensors.filter(function (s) { return (s.name + ' ' + s.defaultName + ' ' + s.device + ' ' + s.path).toLowerCase().includes(words) })
        var devices = {}
        shown.forEach(function (s) { (devices[s.deviceId] = devices[s.deviceId] || []).push(s) })
        var nameOf = function (key) { return devices[key][0].device }
        var keys = Object.keys(devices).sort(function (a, b) { return (nameOf(a) || '￿').localeCompare(nameOf(b) || '￿') })
        return h(React.Fragment, null,
          h('p', null, 'Sending ' + sent + ' of ' + data.sensors.length + ' sensors to Signal K. New sensors start unticked: tick the ones you want.'),
          h('p', { className: 'form-text' }, h('strong', null, 'Also raise an alarm when it turns on'), ' is for smoke, gas or water detectors. The alarm is what sounds the siren and sends the phone message. Without it, the sensor only shows its value. Do not use it on a sensor that reads on when all is well, such as mains power present.'),
          h('p', { className: 'form-text' }, 'A sensor you untick stops sending. Signal K keeps showing its path, empty, until Signal K restarts.'),
          h('input', { className: 'form-control mb-2', type: 'search', placeholder: 'Filter devices and sensors', value: filter, onChange: function (e) { setFilter(e.target.value) } }),
          group('ha-all', (shown.filter(isSent).length === shown.length && shown.length ? 'Deselect all' : 'Select all') + (words ? ' shown' : ''), shown.length, shown.filter(isSent).length, function (value) { shown.forEach(function (s) { choose(s, 'send', value) }) }, true),
          keys.map(function (key, i) { return deviceBlock(key, nameOf(key), devices[key], i + 1) }),
          goneList(),
          Object.entries(data.suggestions).map(function (entry) {
            return h('datalist', { key: entry[0], id: 'ha-paths-' + entry[0] }, entry[1].map(function (path) { return h('option', { key: path, value: path }) }))
          }))
      }

      var pending = changed || Object.keys(choices).length > 0
      var saveBar = h('div', { className: 'd-flex align-items-center gap-3 py-2 border-top position-sticky bottom-0 bg-body' },
        h('button', { type: 'button', className: 'btn btn-primary', disabled: !pending, onClick: save }, 'Save'),
        h('span', { className: message.bad ? 'text-danger' : 'text-secondary', role: 'status' }, message.text))

      return h('div', null,
        section('shortcut', 'A. Shortcut', h('div', null,
          field('url', 'Home Assistant address', '{host} stands for the address you used to open Signal K, so the same shortcut works on the boat’s network and through a VPN.'),
          field('page', 'Page to open', 'Leave empty for the home page, or enter a dashboard, such as dashboard-boat/overview.'),
          tick('newWindow', 'Open in a new window'),
          tick('watchdog', 'Warn if Home Assistant stops responding', 'The Signal K server does the check. For this check, {host} means the server itself.'),
          settings.watchdog && field('watchdogMinutes', 'Minutes between checks', null, { type: 'number', min: 1 }))),
        section('sensors', 'B. Sensors', h('div', null,
          tick('sensors', 'Copy Home Assistant sensors into Signal K', 'Read only: nothing is sent to any device.'),
          settings.sensors && field('token', 'Home Assistant access token', 'In Home Assistant: your profile, Security, Long-lived access tokens. The token gives full access to Home Assistant and is stored on the Signal K server.', { type: 'password', autoComplete: 'new-password' }),
          settings.sensors && (found() || field('integrations', 'Integrations to copy', 'Names separated by commas, such as tuya, zha. Do not add the Signal K integration, or its data would go round in a circle.')))),
        section('list', 'C. List of sensors', sensorList()),
        saveBar)
    }
  }

  return {
    init: function (scope) { shared = scope },
    get: function (module) {
      if (module !== './PluginConfigurationPanel') return Promise.reject(new Error('Unknown module ' + module))
      var versions = shared.react
      var version = Object.keys(versions).sort(function (a, b) { return parseInt(b, 10) - parseInt(a, 10) })[0]
      return versions[version].get().then(function (factory) {
        var Panel = makePanel(factory())
        return function () { return { __esModule: true, default: Panel } }
      })
    }
  }
})()
