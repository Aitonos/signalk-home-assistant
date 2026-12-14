const fs = require('fs')
const vm = require('vm')
const dir = require('path').join(__dirname, '..')
const make = require(dir + '/index.js')
let fail = 0
const check = (label, got, want) => { const ok = got === want; console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : '  got ' + got)); if (!ok) fail++ }

const routes = []
const plugin = make({ get: (p, h) => routes.push([p, h]), setPluginStatus: () => {} })
const ask = () => { let out; routes[0][1]({}, { json: (v) => (out = v) }); return out }
plugin.start({})
check('default settings', JSON.stringify(ask()), JSON.stringify({ url: 'http://{host}:8123/', page: '', newWindow: false }))
plugin.stop(); plugin.start({ page: ' dashboard-barco/barco ' })
check('page configured, one route', ask().page + '|' + routes.length, 'dashboard-barco/barco|1')

const script = fs.readFileSync(dir + '/public/index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
async function open (host, settings) {
  let went = null
  const els = { open: { href: '#', remove () {} }, message: { textContent: '' } }
  vm.runInNewContext(script, {
    URL, AbortController, setTimeout, clearTimeout,
    location: { hostname: host, replace: (u) => (went = u) },
    document: { getElementById: (i) => els[i] },
    fetch: async (u, o) => { if (o.mode === 'no-cors') return {}; if (!settings) throw new Error('offline'); return { ok: true, json: async () => settings } }
  })
  await new Promise((r) => setTimeout(r, 30))
  return went
}
const U = 'http://{host}:8123/'
;(async () => {
  check('home page', await open('192.168.1.10', { url: U, page: '' }), 'http://192.168.1.10:8123/')
  check('boat page', await open('192.168.1.10', { url: U, page: 'dashboard-barco/barco' }), 'http://192.168.1.10:8123/dashboard-barco/barco')
  check('leading slash, Tailscale', await open('100.64.0.10', { url: U, page: '/dashboard-barco/barco' }), 'http://100.64.0.10:8123/dashboard-barco/barco')
  check('whole address pasted', await open('100.64.0.10', { url: U, page: 'http://192.168.1.10:8123/map' }), 'http://100.64.0.10:8123/map')
  check('cannot change host', await open('boat', { url: U, page: '//evil.example/x' }), 'http://boat:8123/evil.example/x')
  check('script as page stays a path', await open('boat', { url: U, page: 'javascript:alert(1)' }), 'http://boat:8123/javascript:alert(1)')
  check('script as address refused', await open('boat', { url: 'javascript:alert(1)', page: 'a' }), null)
  check('no settings answer', await open('openplotter.local', null), 'http://openplotter.local:8123/')

  const beside = async (allowed) => {
    const log = { went: null, opened: [], back: 0 }
    const button = { href: '#', remove () {} }
    const els = { open: button, message: { textContent: '' } }
    vm.runInNewContext(script, {
      URL, AbortController, setTimeout, clearTimeout,
      location: { hostname: 'boat', replace: (u) => (log.went = u) },
      history: { length: 2, back: () => log.back++ },
      window: { open: (u, n) => { log.opened.push(u + ' @' + n); return allowed() ? {} : null } },
      document: { getElementById: (i) => els[i] },
      fetch: async (u, o) => o.mode === 'no-cors' ? {} : ({ ok: true, json: async () => ({ url: U, page: 'map', newWindow: true }) })
    })
    await new Promise((r) => setTimeout(r, 30))
    return { log, button }
  }
  let r = await beside(() => true)
  check('new window: opens beside and goes back', [r.log.opened[0], r.log.back, r.log.went].join('|'), 'http://boat:8123/map @homeassistant|1|')
  let allow = false
  r = await beside(() => allow)
  check('pop-up blocked: stays with the button', [r.log.back, r.log.went, r.button.href].join('|'), '0||http://boat:8123/map')
  allow = true
  let stopped = false
  r.button.onclick({ preventDefault: () => (stopped = true) })
  check('tap opens once and goes back', [r.log.opened.length, r.log.back, stopped].join('|'), '2|1|true')
  const silent = async (protocol, settings) => {
    const log = { went: null, probed: 0 }
    const els = { open: { href: '#', textContent: '' }, retry: { hidden: true }, message: { textContent: '' } }
    vm.runInNewContext(script, {
      URL, AbortController, setTimeout, clearTimeout,
      location: { hostname: 'boat', protocol, replace: (u) => (log.went = u) },
      document: { getElementById: (i) => els[i] },
      fetch: async (u, o) => {
        if (o.mode === 'no-cors') { log.probed++; throw new Error('refused') }
        return { ok: true, json: async () => settings }
      }
    })
    await new Promise((r) => setTimeout(r, 30))
    return { log, els }
  }
  let s = await silent('http:', { url: U, page: 'map', newWindow: true })
  check('not responding: says so and stays', [s.log.went, s.els.message.textContent, s.els.open.textContent, s.els.retry.hidden].join('|'), '|Home Assistant is not responding at http://boat:8123|Open anyway|false')
  s = await silent('https:', { url: U, page: '' })
  check('secure Signal K, plain Home Assistant: no probe', [s.log.probed, s.log.went].join('|'), '0|http://boat:8123/')
  process.exit(fail ? 1 : 0)
})()
