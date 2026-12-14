const DEFAULT_URL = 'http://{host}:8123/'

module.exports = (app) => {
  let url = DEFAULT_URL
  let page = ''
  let newWindow = false
  let routed = false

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
      }
    }
  }

  plugin.start = (options) => {
    url = (options && options.url) || DEFAULT_URL
    page = ((options && options.page) || '').trim()
    newWindow = !!(options && options.newWindow)
    // The page is static, so it asks for the address. Express routes cannot be
    // removed, hence the guard against adding it again on a plugin restart.
    if (!routed) {
      app.get('/signalk-home-assistant/target.json', (req, res) => res.json({ url, page, newWindow }))
      routed = true
    }
    if (app.setPluginStatus) app.setPluginStatus(`Shortcut to ${url} ${page}`.trim())
  }

  plugin.stop = () => {}

  return plugin
}
