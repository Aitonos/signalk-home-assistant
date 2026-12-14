const http = require('http')
const https = require('https')

const DEFAULT_URL = 'http://{host}:8123/'
const DEFAULT_MINUTES = 5
const NOTIFICATION = 'notifications.homeAssistant'

// Any HTTP answer means Home Assistant is alive. The certificate is not checked:
// local servers often use their own, and nothing is sent or read.
const probe = (address) => new Promise((resolve) => {
  try {
    const target = new URL(address)
    const client = target.protocol === 'https:' ? https : http
    const request = client.get(target, { rejectUnauthorized: false, timeout: 15000 }, (response) => {
      response.destroy()
      resolve(true)
    })
    request.on('timeout', () => request.destroy(new Error('timeout')))
    request.on('error', () => resolve(false))
  } catch (e) {
    resolve(false)
  }
})

module.exports = (app, { check = probe, schedule = setTimeout, cancel = clearTimeout } = {}) => {
  let url = DEFAULT_URL
  let page = ''
  let newWindow = false
  let routed = false
  let stopWatchdog = () => {}

  const plugin = {
    id: 'signalk-home-assistant',
    name: 'Home Assistant shortcut',
    description: 'Opens Home Assistant from the Signal K Webapps menu'
  }

  plugin.schema = {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        title: 'Home Assistant address',
        description:
          '{host} stands for the host name you opened Signal K with. Change this only if Home Assistant runs on another machine or port.',
        default: DEFAULT_URL
      },
      page: {
        type: 'string',
        title: 'Page to open',
        description:
          'Leave empty for your Home Assistant home page. To open a dashboard, go to it in Home Assistant and copy what comes after the port in the address bar, for example dashboard-boat/overview.',
        default: ''
      },
      newWindow: {
        type: 'boolean',
        title: 'Open in a new window',
        description:
          'Keep Signal K where it is and open Home Assistant beside it. The first time, your browser may ask you to allow pop-ups from Signal K.',
        default: false
      },
      watchdog: {
        type: 'boolean',
        title: 'Warn if Home Assistant stops responding',
        description:
          'The Signal K server checks Home Assistant and raises a Signal K warning after two failed checks in a row. In this check {host} means the server itself. To get the warning on your phone, use a plugin that forwards notifications, such as Alert Center.',
        default: false
      },
      watchdogMinutes: {
        type: 'number',
        title: 'Minutes between checks',
        minimum: 1,
        default: DEFAULT_MINUTES
      }
    }
  }

  // Raises one warning per outage and clears it when Home Assistant is back.
  const watch = (address, minutes) => {
    let failures = 0
    let warned = false
    let stopped = false
    let timer
    const publish = (state, message) => app.handleMessage(plugin.id, {
      updates: [{
        values: [{
          path: NOTIFICATION,
          value: { state, method: state === 'normal' ? [] : ['visual'], message, timestamp: new Date().toISOString() }
        }]
      }]
    })
    const next = () => { timer = schedule(run, minutes * 60000) }
    const run = async () => {
      const alive = await check(address)
      if (stopped) return
      if (alive) {
        failures = 0
        if (warned) {
          warned = false
          publish('normal', 'Home Assistant is responding again')
        }
      } else if (++failures >= 2 && !warned) {
        warned = true
        publish('warn', `Home Assistant is not responding at ${address}`)
      }
      next()
    }
    next()
    return () => {
      stopped = true
      cancel(timer)
      if (warned) publish('normal', 'Home Assistant is no longer being checked')
    }
  }

  plugin.start = (options) => {
    url = (options && options.url) || DEFAULT_URL
    page = ((options && options.page) || '').trim()
    newWindow = !!(options && options.newWindow)
    stopWatchdog()
    stopWatchdog = () => {}
    if (options && options.watchdog) {
      const minutes = Math.max(1, Number(options.watchdogMinutes) || DEFAULT_MINUTES)
      stopWatchdog = watch(url.replace('{host}', 'localhost'), minutes)
    }
    // The page is static, so it asks for the address. Express routes cannot be
    // removed, hence the guard against adding it again on a plugin restart.
    if (!routed) {
      app.get('/signalk-home-assistant/target.json', (req, res) => res.json({ url, page, newWindow }))
      routed = true
    }
    if (app.setPluginStatus) app.setPluginStatus(`Shortcut to ${url} ${page}`.trim())
  }

  plugin.stop = () => {
    stopWatchdog()
    stopWatchdog = () => {}
  }

  return plugin
}
