// Plugin Config panel of signalk-home-assistant. The Signal K admin loads this
// file and asks for './PluginConfigurationPanel'. It is written by hand, without
// a build step, and uses the admin's own React and styles.
var signalk_home_assistant = (function () { // eslint-disable-line no-unused-vars, camelcase
  var API = '/plugins/signalk-home-assistant/sensors'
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
          h('label', { className: 'form-label', htmlFor: 'ha-' + key }, label),
          h('input', Object.assign({ id: 'ha-' + key, className: 'form-control', type: 'text', value: settings[key], onChange: function (e) { set(key, extra && extra.type === 'number' ? Number(e.target.value) : e.target.value) } }, extra)),
          help && h('div', { className: 'form-text' }, help))
      }

      var tick = function (key, label, help) {
        return h('div', { className: 'form-check mb-3' },
          h('input', { id: 'ha-' + key, className: 'form-check-input', type: 'checkbox', checked: !!settings[key], onChange: function (e) { set(key, e.target.checked) } }),
          h('label', { className: 'form-check-label', htmlFor: 'ha-' + key }, label),
          help && h('div', { className: 'form-text' }, help))
      }

      // A text box with a button that puts its default text back.
      var box = function (s, key, standard, disabled, extra) {
        var now = choices[s.id] || asStored(s)
        var what = key === 'name' ? 'name' : 'Signal K path'
        return h('div', { className: 'input-group input-group-sm mt-1' },
          h('input', Object.assign({ className: 'form-control', type: 'text', 'aria-label': what + ' of ' + s.defaultName, title: what, value: now[key], placeholder: standard, disabled: disabled, onChange: function (e) { choose(s, key, e.target.value) } }, extra)),
          h('button', { type: 'button', className: 'btn btn-outline-secondary', 'aria-label': 'Default ' + what + ' of ' + s.defaultName, title: 'Back to the default ' + what, disabled: disabled || now[key] === standard, onClick: function () { choose(s, key, standard) } }, '\u21ba'))
      }

      var isSent = function (s) { return choices[s.id] ? choices[s.id].send : s.send }

      // A tick box that can also show "some of them".
      var group = function (id, label, count, sentCount, onChange, bold) {
        var all = count > 0 && sentCount === count
        return h('div', { className: 'form-check' },
          h('input', { id: id, className: 'form-check-input', type: 'checkbox', checked: all, disabled: !count, ref: function (el) { if (el) el.indeterminate = sentCount > 0 && !all }, onChange: function () { onChange(!all) } }),
          h('label', { className: 'form-check-label' + (bold ? ' fw-bold' : ''), htmlFor: id }, label))
      }

      var row = function (s) {
        var now = choices[s.id] || asStored(s)
        var editing = !!open[s.id]
        return h('div', { key: s.id, className: 'py-1 ps-3' },
          h('div', { className: 'd-flex flex-wrap align-items-baseline gap-2' },
            h('div', { className: 'form-check mb-0' },
              h('input', { id: 'ha-send-' + s.id, className: 'form-check-input', type: 'checkbox', checked: now.send, onChange: function (e) { choose(s, 'send', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-send-' + s.id }, now.name || s.defaultName)),
            s.binary && h('div', { className: 'form-check mb-0 text-nowrap' },
              h('input', { id: 'ha-alarm-' + s.id, className: 'form-check-input', type: 'checkbox', checked: !!now.alarm, onChange: function (e) { choose(s, 'alarm', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-alarm-' + s.id }, 'Alarm when on')),
            h('span', { className: 'ms-auto text-secondary text-nowrap' }, readable(s)),
            h('button', { type: 'button', className: 'btn btn-sm btn-link py-0', 'aria-expanded': editing, onClick: function () { setOpen(function (before) { return Object.assign({}, before, { [s.id]: !before[s.id] }) }) } }, editing ? 'Done' : 'Edit')),
          now.send && h('div', { className: 'small text-secondary ps-4' }, now.path || s.defaultPath),
          now.send && s.otherSource && h('div', { className: 'small text-warning-emphasis ps-4' }, 'Another source (' + s.otherSource + ') already publishes this path.'),
          editing && h('div', { className: 'row g-1 ps-4' },
            h('div', { className: 'col-sm-5' }, box(s, 'name', s.defaultName, !now.send && !now.alarm, { maxLength: 100 })),
            h('div', { className: 'col-sm-7' }, box(s, 'path', s.defaultPath, !now.send, { spellCheck: false, autoCapitalize: 'off', list: data.suggestions[s.unit] ? 'ha-paths-' + s.unit : undefined }))))
      }

      // One block per Home Assistant device, so that what a device offers is chosen together.
      var deviceBlock = function (device, sensors) {
        var on = sensors.filter(isSent).length
        var title = (device.name || 'Other sensors') + ' (' + on + ' of ' + sensors.length + ')'
        return h('div', { key: device.name, className: 'border-bottom py-2' },
          group('ha-device-' + device.name, title, sensors.length, on, function (value) { sensors.forEach(function (s) { choose(s, 'send', value) }) }, true),
          sensors.map(row))
      }

      var goneList = function () {
        if (!data.gone || !data.gone.length) return null
        return h('div', { className: 'mt-3' },
          h('h6', null, 'No longer in Home Assistant'),
          h('p', { className: 'form-text' }, 'Your choices for these are forgotten after a week, except for alarms.'),
          data.gone.map(function (g) {
            return h('div', { key: g.id, className: 'd-flex align-items-baseline gap-2 py-1' },
              h('span', null, g.name),
              g.alarm && h('span', { className: 'text-danger' }, 'Alarm sensor: nothing is watching it.'),
              h('span', { className: 'text-secondary' }, g.days ? g.days + ' days' : 'today'),
              h('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary ms-auto', onClick: function () { forget(g.id) } }, 'Forget'))
          }))
      }

      var sensorList = function () {
        if (!copying) return h('p', { className: 'text-secondary' }, 'Tick the box above, paste a token and press Save to see the sensors here.')
        if (!data) return h('p', null, 'Loading…')
        if (!data.connected) {
          return h('p', { className: 'text-danger' }, 'Not connected to Home Assistant yet. ',
            h('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', onClick: function () { setReload(function (n) { return n + 1 }) } }, 'Try again'))
        }
        if (!data.sensors.length) {
          return h(React.Fragment, null,
            h('p', null, 'Home Assistant has no sensors left from these integrations, so there is nothing to copy. When you no longer need this, untick “Copy Home Assistant sensors into Signal K” and save.'),
            goneList())
        }
        var words = filter.toLowerCase()
        var sent = data.sensors.filter(isSent).length
        var shown = data.sensors.filter(function (s) { return (s.name + ' ' + s.defaultName + ' ' + s.device + ' ' + s.path).toLowerCase().includes(words) })
        var devices = {}
        shown.forEach(function (s) { (devices[s.device] = devices[s.device] || []).push(s) })
        var names = Object.keys(devices).sort(function (a, b) { return (a || '￿').localeCompare(b || '￿') })
        return h(React.Fragment, null,
          h('p', null, sent + ' of ' + data.sensors.length + ' sensors go to Signal K. New sensors start unticked.'),
          h('p', { className: 'form-text' }, '“Alarm when on” is for sensors that read on when something is wrong, such as smoke, gas or water; not for one that reads on when all is well, such as mains present. A sensor you untick stays empty in Signal K until Signal K restarts.'),
          h('input', { className: 'form-control mb-2', type: 'search', placeholder: 'Filter sensors', value: filter, onChange: function (e) { setFilter(e.target.value) } }),
          group('ha-all', (shown.filter(isSent).length === shown.length && shown.length ? 'Deselect all' : 'Select all') + (words ? ' shown' : ''), shown.length, shown.filter(isSent).length, function (value) { shown.forEach(function (s) { choose(s, 'send', value) }) }, true),
          names.map(function (name) { return deviceBlock({ name: name }, devices[name]) }),
          goneList(),
          Object.entries(data.suggestions).map(function (entry) {
            return h('datalist', { key: entry[0], id: 'ha-paths-' + entry[0] }, entry[1].map(function (path) { return h('option', { key: path, value: path }) }))
          }))
      }

      var pending = changed || Object.keys(choices).length > 0
      var saveBar = h('div', { className: 'd-flex align-items-center gap-3 my-3' },
        h('button', { type: 'button', className: 'btn btn-primary', disabled: !pending, onClick: save }, 'Save'),
        h('span', { className: message.bad ? 'text-danger' : 'text-secondary', role: 'status' }, message.text))

      return h('div', null,
        h('h5', null, 'Shortcut'),
        field('url', 'Home Assistant address', '{host} stands for the host name you opened Signal K with.'),
        field('page', 'Page to open', 'Empty for the home page, or a dashboard such as dashboard-boat/overview.'),
        tick('newWindow', 'Open in a new window'),
        tick('watchdog', 'Warn if Home Assistant stops responding'),
        settings.watchdog && field('watchdogMinutes', 'Minutes between checks', null, { type: 'number', min: 1 }),
        h('h5', { className: 'mt-4' }, 'Sensors'),
        tick('sensors', 'Copy Home Assistant sensors into Signal K', 'Read only: nothing is sent to any device.'),
        settings.sensors && field('token', 'Home Assistant access token', 'In Home Assistant: your profile, Security, Long-lived access tokens. It gives full access to Home Assistant and is stored on the Signal K server.', { type: 'password', autoComplete: 'new-password' }),
        settings.sensors && field('integrations', 'Integrations to copy', 'Separated by commas. Leave out the Signal K integration, or its data would come back.'),
        saveBar,
        settings.sensors && sensorList(),
        settings.sensors && data && data.connected && data.sensors.length > 6 && saveBar)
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
