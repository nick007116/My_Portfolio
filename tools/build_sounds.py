"""Rebuild assets/sounds/*.mp3 from the original WAV files in sources/sounds/.

The site plays small MP3s (about 190 KB for all 17) instead of the original
WAVs (about 1.5 MB). Each file is encoded at its own sample rate: 80 kbps for
stereo cues (startup, shutdown, log on/off, tada) and 56 kbps for the mono
system sounds, which is transparent for these 22 kHz recordings.

Needs ffmpeg on PATH (https://ffmpeg.org). Usage, from the repo root:
    python tools/build_sounds.py

To change which file an event plays, edit MAP below and SOUND_FILES in js/core.js.
"""

import shutil
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources" / "sounds"
OUT = ROOT / "assets" / "sounds"

# original file in sources/sounds/ -> compressed file in assets/sounds/
MAP = {
    "Windows XP Startup.wav": "xp-startup.mp3",
    "Windows XP Logon Sound.wav": "xp-logon.mp3",
    "Windows XP Logoff Sound.wav": "xp-logoff.mp3",
    "Windows XP Shutdown.wav": "xp-shutdown.mp3",
    "Windows XP Critical Stop.wav": "xp-critical-stop.mp3",
    "Windows XP Exclamation.wav": "xp-exclamation.mp3",
    "Windows XP Error.wav": "xp-error.mp3",
    "Windows XP Ding.wav": "xp-ding.mp3",
    "Windows XP Balloon.wav": "xp-balloon.mp3",
    "tada.wav": "xp-tada.mp3",
    "Windows XP Recycle.wav": "xp-recycle.mp3",
    "Windows XP Start.wav": "xp-start.mp3",
    "Windows XP Menu Command.wav": "xp-menu-command.mp3",
    "Windows XP Restore.wav": "xp-restore.mp3",
    "Windows XP Minimize.wav": "xp-minimize.mp3",
    "Windows XP Hardware Insert.wav": "xp-hardware-insert.mp3",
    "Windows XP Hardware Remove.wav": "xp-hardware-remove.mp3",
}


def main() -> int:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ffmpeg was not found on PATH. Install it from https://ffmpeg.org and run this again.")
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    total_in = total_out = 0
    for name, target in MAP.items():
        src = SRC / name
        if not src.is_file():
            print(f"missing: {src.relative_to(ROOT)}")
            continue
        with wave.open(str(src)) as w:
            channels, rate = w.getnchannels(), w.getframerate()
        kbps = 80 if channels == 2 else 56
        dest = OUT / target
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-ar", str(rate), "-ac", str(channels), "-codec:a", "libmp3lame", "-b:a", f"{kbps}k", str(dest)],
            check=True,
        )
        total_in += src.stat().st_size
        total_out += dest.stat().st_size
        print(f"{target:<26} {channels}ch {rate} Hz {kbps} kbps  {dest.stat().st_size / 1024:6.1f} KB")
    print(f"total {total_in / 1024:.0f} KB -> {total_out / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
