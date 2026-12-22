# Home Assistant for Signal K

Puts Home Assistant and Signal K to work together:

- **Shortcut.** Home Assistant in the Signal K **Webapps** menu.
- **Watchdog.** A warning if Home Assistant stops responding.
- **Sensors in Signal K.** Your Home Assistant sensors in KIP or any Signal K
  app, the ones you choose, with the names and paths you choose.
- **Alarms.** A smoke, gas or water sensor that turns on raises a Signal K alarm.

Only the shortcut is on after installing; the rest is off until you switch it on.
You need a Signal K server and a Home Assistant that is already running. This
plugin does not install it.

## Use

1. Install the plugin and restart Signal K. **Home Assistant** appears in
   *Webapps*.
2. Open *Server → Plugin Config → Home Assistant*. Everything is set there, in
   three folded blocks: **A** shortcut and connection, **B** sensor
   integrations, **C** list of sensors.
3. To copy sensors: in Home Assistant create a long-lived access token (your
   profile, Security), paste it in block A, tick the copy option in B, press
   Save and tick the sensors you want in C. New sensors start unticked.

If Home Assistant runs on another device, write its real address in block A
(`http://192.168.1.50:8123/`), not `{host}`.

It only reads from Home Assistant: nothing is sent to any device. The token
gives full access to Home Assistant, so keep it safe.

## More

[Full guide](https://github.com/Aitonos/signalk-home-assistant/blob/main/docs/GUIDE.md):
watchdog and phone warnings, choosing sensors and paths, alarms, limits.
[Changelog](CHANGELOG.md).

Independent project, not affiliated with Home Assistant or the Open Home
Foundation. The icon is their logo, a trademark under
[CC BY-NC-SA 4.0](https://github.com/home-assistant/assets/blob/master/LICENSE.md),
not covered by this project's license. AGPL-3.0-or-later, Aitonos.
