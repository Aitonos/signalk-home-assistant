# Changelog

## 0.4.0 - 2026-12-22

Fewer paths, chosen by device, and a warning when an alarm sensor goes silent.

- **New sensors start unticked.** Only what you tick goes to Signal K. What you
  had ticked in 0.3.0 and saved stays as it was. If you had never saved the list,
  the sensors were all being sent and now none is: tick the ones you want.
- **Three blocks that fold.** The settings page is now A. Shortcut and connection,
  B. Sensor integrations into Signal K and C. List of sensors, with the field names in bold.
  They start folded, and a click anywhere on a title folds or unfolds it. The
  installed version is shown at the top.
- **Grouped by device, folded and numbered.** A numbered block for each device,
  with its own tick box, so that you choose together what a temperature probe or
  a smart plug offers. Unfold only the ones you need; the name and path boxes are
  behind **Edit**, which makes the list much shorter.
- **Tell devices apart.** Each device shows where it comes from (Tuya, Zigbee
  (ZHA)...) and when it was last updated, even folded. Unfolded, it shows its
  make, model, ID, serial number and version, and a link to its page in Home
  Assistant.
- **Integrations to be copied is a list.** A folded list with a tick box for each
  integration of your devices, such as Tuya or Zigbee (ZHA), with its number of
  sensors. The integrations that bring Signal K data into Home Assistant
  (`signalk_ha`, `rest`, `template`) are not offered, so the data can no longer
  go round in a circle; `signalk_ha` is also left out if typed.
- **Home Assistant on another device.** The help and the README now say to write
  its real address instead of `{host}`, because for the Signal K server `{host}`
  means itself.
- **The token is with the address.** Block A holds the address, the page and the
  access token.
- **Stale choices.** Choices for sensors Home Assistant no longer has are
  forgotten after a week. An alarm is never forgotten by itself: the page says
  that nothing is watching it, until you press **Forget**. Before, they stayed
  for ever.
- **Alarm sensors that go silent.** A sensor marked as an alarm with no reading
  for ten minutes raises a warning,
  `notifications.sensors.homeAssistant.<name>Offline`, without sound.
- **Path in use.** The list says when another source already publishes the path
  you chose.
- Clearer texts: what the alarm box is for, what `{host}` stands for, that a
  path you untick stays empty until Signal K restarts, and a message when there
  is nothing left to copy.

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
