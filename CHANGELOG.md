# Changelog

## 0.3.0 - unreleased

- Optional copy of Home Assistant sensors into Signal K, under
  `sensors.homeAssistant`, in Signal K units. Read only, off by default.
- The Plugin Config page lists the sensors: choose which are copied and the
  Signal K path of each one, or select and deselect them all.
- Sensor names read "Device: Sensor", and each sensor can be given its own.
- Sensor copying reconnects after Home Assistant restarts.
- Any on/off sensor can raise a Signal K alarm when it turns on, for
  notification plugins to forward.
- Needs Node.js 22 or later for that option.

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
