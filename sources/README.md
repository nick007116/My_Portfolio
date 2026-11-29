# Sources

Original files the site's assets are built from. **Nothing in this folder is loaded by the
website** — it only feeds the build scripts in `tools/`.

- `sounds/` — the original Windows XP WAV files. `python tools/build_sounds.py` compresses the 17
  the site uses into `assets/sounds/*.mp3` (needs ffmpeg). The other WAVs are unused.
- `sounds/midi/` — XP's sample MIDI tunes (unused).
- `download/` — the archive the sounds came from (zip + its metadata). Everything in it is already
  extracted into `sounds/`, so this folder can be deleted.

Unused files can be deleted at any time; the site doesn't reference them.
