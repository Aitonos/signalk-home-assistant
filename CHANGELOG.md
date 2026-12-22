# Changelog

## 0.4.0 - 2026-12-22

- New sensors start unticked: only what you tick goes to Signal K.
- Settings in three folded blocks, with the installed version at the top.
- Sensors grouped by device, with where each comes from (Tuya, Zigbee...), last update and a link to its Home Assistant page.
- Integrations to be copied: a list to tick. The Signal K one is never copied, so data cannot go round in a circle.
- Token now with the address and page.
- Choices for sensors Home Assistant no longer has are forgotten after a week; an alarm is never forgotten by itself.
- Warning when an alarm sensor sends nothing for ten minutes.
- The list says when another source already publishes a path.
- Help for Home Assistant on another device.

## 0.3.0 - 2026-12-17

No longer just a shortcut: the plugin now brings Home Assistant sensors into
Signal K. Everything new is off until you switch it on.

- **Sensors in Signal K.** Home Assistant sensors and binary sensors appear live
  under `sensors.homeAssistant`, in Signal K units, ready for KIP or any other
  Signal K app. It only reads: nothing is sent to any device.
- **You choose.** The Plugin Config page lists the sensors: tick the ones to
  copy, one by one or all at once, and edit the name and the Signal K path of
  each. A button next to each box puts the default back.
- **Alarms.** Any on/off sensor, such as smoke, gas or water, can raise a Signal K
  alarm when it turns on, for notification plugins such as Alert Center to
  forward.
- The connection comes back by itself after Home Assistant restarts.
- The plugin is now called **Home Assistant** in the Plugin Config page.
- Copying sensors needs Node.js 22 or later, and a Home Assistant access token.

## 0.2.1 - 2026-12-14

- Recommends **Alert Center**, to get the watchdog warning on your phone, and
  says so in the README and in the settings.
- Screenshots in the App Store.

## 0.2.0 - 2026-12-14

- Optional watchdog: a Signal K warning when Home Assistant stops responding,
  cleared when it is back. Off by default.

## 0.1.1 - 2026-12-14

- The icon has a margin, so Signal K no longer clips it.
- It says so when Home Assistant is not responding, with **Try again**.
- README: what has to be installed.

## 0.1.0 - 2026-12-14

- First release: a **Home Assistant** entry in the Signal K Webapps menu.
- Choose the Home Assistant address and the page or dashboard to open.
- Optionally open it in a new window.
