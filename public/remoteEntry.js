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
            if (copying && !body.connected && ++tries < 10) timer = setTimeout(load, 3000)
          }, function (e) { if (!stopped) setMessage({ text: e.message, bad: true }) })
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

      var row = function (s) {
        var now = choices[s.id] || asStored(s)
        return h('div', { key: s.id, className: 'border-bottom py-2' },
          h('div', { className: 'd-flex justify-content-between gap-2' },
            h('div', { className: 'form-check' },
              h('input', { id: 'ha-send-' + s.id, className: 'form-check-input', type: 'checkbox', checked: now.send, onChange: function (e) { choose(s, 'send', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-send-' + s.id }, now.name || s.defaultName)),
            s.binary && h('div', { className: 'form-check ms-auto text-nowrap' },
              h('input', { id: 'ha-alarm-' + s.id, className: 'form-check-input', type: 'checkbox', checked: !!now.alarm, onChange: function (e) { choose(s, 'alarm', e.target.checked) } }),
              h('label', { className: 'form-check-label', htmlFor: 'ha-alarm-' + s.id }, 'Alarm when on')),
            h('span', { className: 'text-secondary text-nowrap' }, readable(s))),
          h('div', { className: 'row g-1' },
            h('div', { className: 'col-sm-5' }, box(s, 'name', s.defaultName, !now.send && !now.alarm, { maxLength: 100 })),
            h('div', { className: 'col-sm-7' }, box(s, 'path', s.defaultPath, !now.send, { spellCheck: false, autoCapitalize: 'off', list: data.suggestions[s.unit] ? 'ha-paths-' + s.unit : undefined }))))
      }

      var sensorList = function () {
        if (!copying) return h('p', { className: 'text-secondary' }, 'Tick the box above, paste a token and press Save to see the sensors here.')
        if (!data) return h('p', null, 'Loading…')
        if (!data.connected) {
          return h('p', { className: 'text-danger' }, 'Not connected to Home Assistant yet. ',
            h('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', onClick: function () { setReload(function (n) { return n + 1 }) } }, 'Try again'))
        }
        var words = filter.toLowerCase()
        var sent = data.sensors.filter(function (s) { return choices[s.id] ? choices[s.id].send : s.send }).length
        var shown = data.sensors.filter(function (s) { return (s.name + ' ' + s.defaultName + ' ' + s.path).toLowerCase().includes(words) })
        var on = shown.filter(function (s) { return choices[s.id] ? choices[s.id].send : s.send }).length
        var all = shown.length > 0 && on === shown.length
        var toggleAll = h('div', { className: 'form-check py-1' },
          h('input', { id: 'ha-all', className: 'form-check-input', type: 'checkbox', checked: all, disabled: !shown.length, ref: function (box) { if (box) box.indeterminate = on > 0 && !all }, onChange: function () { shown.forEach(function (s) { choose(s, 'send', !all) }) } }),
          h('label', { className: 'form-check-label fw-bold', htmlFor: 'ha-all' }, (all ? 'Deselect all' : 'Select all') + (words ? ' shown' : '')))
        return h(React.Fragment, null,
          h('p', null, sent + ' of ' + data.sensors.length + ' sensors go to Signal K. You can edit the name and the Signal K path of each one; \u21ba puts the default back.'),
          h('input', { className: 'form-control mb-2', type: 'search', placeholder: 'Filter sensors', value: filter, onChange: function (e) { setFilter(e.target.value) } }),
          toggleAll,
          shown.map(row),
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
