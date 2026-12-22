# Home Assistant for Signal K: full guide

The short version is in the [README](../README.md). This is everything else.

Puts Home Assistant and Signal K to work together:

- **Shortcut.** **Home Assistant** appears in the Signal K **Webapps** menu: tap
  it and Home Assistant opens.
- **Watchdog.** A warning if Home Assistant stops responding.
- **Sensors in Signal K.** Temperature, humidity, battery, power, smoke, water
  and any other sensor of Home Assistant, live in KIP or any other Signal K app.
  You choose which ones, and the name and path of each.
- **Alarms.** A smoke, gas or water sensor that turns on raises a Signal K alarm,
  which a notification plugin can send to your phone.

Only the shortcut is active after installing. The rest is off until you switch it
on.

## What you need

- A **Signal K server**.
- **Home Assistant already installed and running**, reachable from the phone,
  tablet or computer you browse with. This plugin does not install it. Any
  [installation type](https://www.home-assistant.io/installation/) works, on the
  same computer as Signal K or on another one.
- A Home Assistant user, to log in.

**Docker is only needed if you run Home Assistant as a container**, which is the
usual way to put it on the same computer as Signal K. Home Assistant Operating
System is a whole operating system, so it needs a machine of its own.

Optional: to see your boat data inside Home Assistant you also need something
that brings it there, such as the
[Signal K integration for Home Assistant](https://github.com/msallin/signalk-ha).
It is a separate project. This plugin works in the other direction only: from
Home Assistant into Signal K.

## Use

Install the plugin and restart Signal K. It is enabled by default.

If Home Assistant does not answer, the page says so and shows the address it
tried, with **Try again** and **Open anyway**.

To open one dashboard instead of the home page, fill in **Page to open** in
*Server → Plugin Config → Home Assistant*: go to the dashboard in Home
Assistant and copy what comes after the port in the address bar, for example
`dashboard-boat/overview`.

Signal K opens web apps in the same tab. Tick **Open in a new window**, next to
**Page to open**, to keep
Signal K where it is: Home Assistant opens beside it, though your browser may
not switch to it by itself. If the browser blocks the pop-up you get a button to
tap; allow pop-ups for Signal K to skip that step.

By default it opens port 8123 on the same host you use for Signal K, so one
shortcut works whether you reach the boat by name or by IP address.

If Home Assistant runs on another machine or port, set its address in
*Server → Plugin Config → Home Assistant*, for example
`http://homeassistant.local:8123/`. `{host}` in the address is replaced by the
address you used to open Signal K, in your browser: the boat's network name or
IP address, or the one a VPN gives you. So the same shortcut works wherever you
are, with no address to change.

**Home Assistant on another device.** Write its real address, such as
`http://192.168.1.50:8123/`, and not `{host}`. The Signal K server uses the same
address to check Home Assistant and to copy its sensors, and for the server
`{host}` means the Signal K server itself, so it would look in the wrong place.
The address has to work from your browser and from the Signal K server at once;
there is no separate address for each yet. An `https` address with its own
(self-signed) certificate is accepted by the watchdog, but not yet for copying
sensors.

## Watchdog

Tick **Warn if Home Assistant stops responding** and the Signal K server checks
it every five minutes (you can change that). After two failed checks in a row it
raises one warning, `notifications.homeAssistant`, so whatever already forwards
your Signal K notifications can tell you. It clears when Home Assistant answers
again. Off by default.

It notices that Home Assistant is down, not that one of its sensors is, and it
cannot warn you when the Signal K computer itself is down.

### Get the warning on your phone

The warning is an ordinary Signal K notification: on its own it only shows inside
Signal K and the apps that read it. To receive it on your phone, install a plugin
that forwards notifications. It was tested with
[Alert Center](https://github.com/arodus/signalk-alert-center)
(`signalk-alert-center`) and Telegram; Alert Center can also deliver to ntfy,
Discord, Pushover and PagerDuty. It is a separate project, and the shortcut and
the watchdog work without it.

## Sensors in Signal K

Tick **Copy Home Assistant sensors into Signal K** to see them in KIP or in any
other Signal K app. You need a long-lived access token: in Home Assistant open
your profile, then **Security**, **Long-lived access tokens**, **Create token**,
and paste it in block A of the plugin settings, with the address and the page.

The sensors and binary sensors of the integrations you tick appear under
`sensors.homeAssistant`, named after their Home Assistant id. **Integrations to be
copied** is a folded list of the integrations of your devices, such as Tuya or
Zigbee (ZHA), each with its number of sensors. By default it copies `tuya` and
`zha`. The integrations that bring Signal K data into Home Assistant (`signalk_ha`,
`rest`, `template`) are not offered, because copying them would send the data
round in a circle, and the plugin also leaves out `signalk_ha` if it is typed in
the settings. Temperatures are converted to kelvin, percentages to ratios and so
on, so Signal K apps show them in your own units. On/off sensors are 1 or 0. A
sensor Home Assistant cannot reach has no value, and so do all of them while the
connection is down.

### Choose sensors and paths

The settings page, in *Server → Plugin Config → Home Assistant*, shows the
installed version at the top and has three blocks that start folded (click
anywhere on a title to open it): **A. Shortcut and connection** (address, page,
token), **B. Sensor integrations into Signal K** and **C. List of sensors**. The
list has numbered blocks, one for each Home Assistant device, so that what a
device offers is chosen together: a temperature probe may give its temperature
and battery but not its humidity, a smart plug its power but not its current.
Each device is folded: unfold the ones you need. The box next to its name ticks
all its sensors, and the list shows when something inside is ticked.

Each device shows where it comes from (Tuya, Zigbee (ZHA)...) and **Last
update**, when Home Assistant last updated a value of it (not always the last
time the device spoke). Unfolded, it shows its make and model, its ID, serial
number and version when Home Assistant has them. **Open in Home Assistant** goes
to the device's page there, where you can rename, disable or delete it. A filter unfolds the devices
it finds.

**New sensors start unticked**: only what you tick goes to Signal K, under
`sensors.homeAssistant`. **Save** applies at once, and the list follows Home
Assistant by itself: a new sensor shows up within ten seconds.

**Edit** next to a sensor opens its name and path boxes. Give it the Signal K
path you prefer, for example `environment.inside.refrigerator.temperature`; common
paths are suggested for each unit. If another source already publishes the path
you choose, the list says so. What you type as a name is the one Signal K and
the apps that read it show, and the one used in alarm messages. An empty box
keeps the automatic "Device: Sensor" name. Nothing is changed in Home Assistant.
Both boxes start filled in, ready to edit, and the ↺ button next to each one
puts the default back. To see the suggested paths, empty the path box.

A sensor you untick stops sending. Signal K keeps showing its path, empty, until
Signal K restarts. Your choices for sensors that Home Assistant no longer has are
forgotten after a week, without a word, except for an alarm: the page says that
nothing is watching it, until you press **Forget**. When Home Assistant has no
sensors left from the integrations you list, the page says so: that is the time
to untick the option, and the plugin has nothing left to do.

### Alarms

A sensor and its alarm are two things. The sensor is a value, 1 or 0, that
Signal K shows. Tick **Also raise an alarm when it turns on** next to a smoke,
gas or water detector, and when it turns on Signal K also raises an alarm,
`notifications.sensors.homeAssistant.<name>`, which clears when the sensor reads
off again. The alarm is what sounds a siren and reaches your phone through a
notification plugin such as Alert Center; without it the sensor only shows its
value. A sensor that stops answering keeps its alarm. Use it only for sensors
that read on when something is wrong, not for one that reads on when all is
well, such as mains power present.

A sensor marked as an alarm that Home Assistant cannot read for ten minutes (it
is unavailable, no longer exists, or the connection to Home Assistant is down)
cannot raise its alarm, so Signal K raises a warning about it,
`notifications.sensors.homeAssistant.<name>Offline`, without sound, and clears
it when the readings are back.

This is not a replacement for the detector's own siren: it needs Home
Assistant, Signal K and the sensor's connection to be working, and sensors that
report through a cloud also need Internet.

Paths used to steer the boat or raise alarms (`navigation`, `steering`,
`notifications`, wind and depth) are not accepted. If another source already
writes to the path you choose, the two will take turns on it, and the list warns you.

It only reads. The token gives full access to Home Assistant and is kept in the
plugin settings on the Signal K server, so it is also part of any backup of
them. You can delete it in Home Assistant at any time. This option needs Node.js
22 or later.

## What it does not do

It does not embed Home Assistant inside Signal K, send anything to your devices
or log you in. Home Assistant asks for your login as usual.

This is an independent project, not affiliated with or endorsed by Home
Assistant or the Open Home Foundation.

## Icon

`public/icon.png` is the unmodified Home Assistant logo, with a clear margin around it. It is a trademark and
property of the Open Home Foundation, published under
[CC BY-NC-SA 4.0](https://github.com/home-assistant/assets/blob/master/LICENSE.md),
and is **not** covered by this project's AGPL license. It is used only to point
to Home Assistant, in a free, non-commercial project. See the
[brand guidelines](https://contributors.home-assistant.io/brand/name-and-logo/).

## License

AGPL-3.0-or-later, Aitonos. See `LICENSE` and `NOTICE`.
