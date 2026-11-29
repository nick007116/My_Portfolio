# Sounds

The Windows XP sound scheme, as small MP3s (about 190 KB for all 17 files). They are compressed
from the original WAVs in [`sources/sounds/`](../../sources/sounds) by `tools/build_sounds.py`.

## What plays when

| Event | File |
| --- | --- |
| Startup (first log on after boot) | `xp-startup.mp3` |
| Log on again (after Log Off / Switch User) | `xp-logon.mp3` |
| Log Off | `xp-logoff.mp3` |
| Turn Off / Restart | `xp-shutdown.mp3` |
| Error message (Critical Stop) | `xp-critical-stop.mp3` |
| Warning message (Exclamation) | `xp-exclamation.mp3` |
| Information message (Asterisk) | `xp-error.mp3` |
| Question / default beep | `xp-ding.mp3` |
| Notification balloon | `xp-balloon.mp3` |
| Secret found | `xp-tada.mp3` |
| Empty Recycle Bin | `xp-recycle.mp3` |
| Folder navigation click | `xp-start.mp3` |
| Menu command | `xp-menu-command.mp3` |
| Open / maximize / restore a window | `xp-restore.mp3` |
| Close / minimize a window | `xp-minimize.mp3` |
| Wake from Stand By | `xp-hardware-insert.mp3` |
| Device removed | `xp-hardware-remove.mp3` |

## How they load (built for slow connections)

Nothing is downloaded up front:

- the Startup sound (48 KB) is fetched while the Welcome screen is showing;
- the small everyday sounds (open, close, minimize, errors, clicks — about 40 KB) are fetched once
  the desktop is idle, and skipped on Data Saver or 2G/3G connections;
- log off, shutdown, recycle, tada and hardware sounds are fetched only when their dialog or
  action starts;
- a sound that hasn't arrived in time is skipped rather than played late, and nothing is fetched
  while sound is muted or the scheme is set to No Sounds.

The mapping lives in `SOUND_FILES` in `js/core.js`.
