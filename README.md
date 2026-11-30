# Portfolio XP

Urranki Nikhil's portfolio as a working Windows XP desktop: boot screen, Welcome screen,
Start menu, Explorer, Command Prompt, Notepad, Control Panel, Snake, Minefield and 11 hidden secrets.

Plain HTML/CSS/JS, no framework. It runs as-is for development (open `index.html` or serve the
folder). For production, a small build minifies it and adds offline caching (see **Deploy**).

## Edit the portfolio content

Everything personal lives in **`js/data.js`** → the `ME` object: about text, projects (mark up to
three with `featured: true` for the About Me page; add `links: [{ label, url }]` to show buttons),
skills, socials and the résumé path. Every window reads from it. The same file defines what's in
My Computer, C:\ and the Recycle Bin, and the list of secrets.

## Deploy (Vercel)

Push to GitHub and Vercel builds and deploys it. `vercel.json` tells Vercel to run
`npm run build` (`tools/build.mjs`) and publish only the `dist/` folder. Nothing to set in the
Vercel dashboard. To try the production build locally: `npm install`, then `npm run build`, then
serve `dist/` with any static server.

The build changes no source files. It:

- **Inlines the boot/Welcome/desktop CSS into `index.html`** (≈10 KB compressed), so the boot
  screen paints as soon as the HTML arrives, with no stylesheet requests first.
- **Merges and minifies** `core.js` + `data.js` + `lqip.js` + `shell.js` into one file loaded at
  high priority (−23% bytes). `apps.js`, the CSS and the games are minified too.
- **Puts a content hash in every code file name** (`_app/app.3f2a….js`). Vercel's CDN and
  browsers cache those forever (`vercel.json` headers); a change gets a new name.
- **Writes a service worker** (`tools/sw.js` → `dist/sw.js`) that keeps the desktop in each
  visitor's browser. Repeat visits make **zero network requests** and work offline. After a
  deploy, returning visitors get the new version on their next visit (it downloads in the
  background on the visit before).
- Copies `assets/`, `favicon.png`, `resume.pdf` and `og.jpg`. Everything else in the repo (source
  images, `sources/`, `tools/`) is no longer published.
- Fills in the live domain in the link-preview tags (`og:image` etc.) from Vercel's
  `VERCEL_PROJECT_PRODUCTION_URL`, so a custom domain works without edits.

## Built for speed

What a first visit downloads, in order (≈200 KB to a fully drawn desktop; repeat visits: 0 KB):

1. **Boot screen**: `index.html` with its CSS inline and the 9 KB logo (preloaded from `<head>`).
2. **Welcome**: one minified script (≈29 KB). Then, at high priority, the windows' code; at low
   priority, the desktop icons, the wallpaper and the startup sound.
3. **Desktop**: the desktop is drawn **behind the "welcome" screen**, so it appears complete with
   no first-layout stutter. One account and no
   password means it logs straight on after booting, like real XP, with no name to click.
4. **On demand**: each window's images when it opens, the games the first time they're played,
   other sounds when needed (small ones fetched once the page is idle, skipped on slow connections).

Other details:

- **Wallpapers are AVIF** where supported (25–50% smaller than WebP and measurably sharper), WebP
  otherwise, sized to the screen. A ~200-byte blurred preview of the photo (`js/lqip.js`) shows
  instantly and the full photo fades in over it.
- Dragging a window moves it on the GPU (no layout work per frame); resizing relayouts at most
  once per frame.
- The clock is formatted by hand: the first `toLocaleTimeString()` call cost ~190 ms on a
  mid-range phone.
- Browsers only allow sound after a click, tap or key press. The site starts on its own, so the
  startup sound plays (with "welcome") for visitors who click, tap or press a key during boot;
  for everyone else the start is silent and their first click gets its own sound.

- **Full screen**: the monitor icon in the tray (and, on a computer, the welcome balloon on a
  visit's first log on) hides the browser's tabs and address bar, like Internet Explorer's View >
  Full Screen (F11) on XP. Esc leaves it. Not offered on iPhones, where Safari doesn't allow it.
  The welcome and hidden-secrets balloons are skipped on phones and tablets.

To regenerate the wallpapers (WebP + AVIF + previews): `python tools/build_assets.py --wallpapers`.

## Contact form (real e-mail)

Contact Me sends messages to `/api/contact` (`api/contact.js`), a Vercel Function that e-mails
them to you with Nodemailer through Gmail. It's free, and Gmail allows about 500 messages a day.

| Variable | Value |
| --- | --- |
| `GMAIL_USER` | The Gmail address that sends the messages |
| `GMAIL_APP_PASSWORD` | A Google **App password** for that account (not your normal password). Turn on 2-Step Verification, then create one at https://myaccount.google.com/apppasswords |
| `CONTACT_TO` | Optional: where messages arrive (defaults to `GMAIL_USER`) |

- **Local:** create a file named `.env.local` with those three lines (`NAME=value`). Then run `npm install` and
  `npm run dev`, and open http://localhost:3000. `.env.local` is git-ignored.
- **Production:** in Vercel, open the project, then Settings > Environment Variables. Add the
  three variables for Production (and Preview), then redeploy, because new variables only apply
  to new deployments.

Security: the password only exists on the server. Only this site can call the function. Every
field is checked again on the server (lengths, a valid e-mail address, no line breaks in headers).
Mail is plain text with the visitor only in Reply-To. Spam bots are filtered by a hidden field and
a typing-time check, each visitor can send 5 messages per 10 minutes, and errors never show server
details.

## Visitors' files

Visitors can save text files from Notepad (Desktop or C:\), delete things to the Recycle Bin,
restore them, or delete them for good. All of it is stored in **that visitor's own browser**
(`localStorage` key `xp:files`). Nothing is uploaded, nothing is downloaded to their computer, and
other visitors always see the original portfolio. Clearing site data resets it. The code is in
`js/data.js` under "visitor's own changes".

The browser's Back button, a mouse's back button and touchpad swipe-back step back inside the
desktop (folder by folder, then closing windows in the order they were opened) instead of leaving
the site.

## Sounds

The Windows XP sound scheme lives in `assets/sounds/` as MP3s (≈190 KB for all 17), compressed from
the original WAVs in `sources/sounds/` by `python tools/build_sounds.py`. See
[`assets/sounds/README.md`](assets/sounds/README.md) for which file plays when.

**Timing rule: a sound starts exactly with what it belongs to, or not at all.**

- The everyday sounds (≈34 KB) are fetched and decoded during boot on every connection; log on/off,
  shut down and the rest once the desktop is idle. The audio device opens on the first click, tap
  or key press, so the first sound is instant.
- The startup/log-on sound starts in the same frame as "welcome" (boot waits for it, at most
  2.5 s, if it hasn't finished downloading). Log off and shut down
  start their sound in the same frame as their first screen, and the next screen waits until it
  has finished.
- If a sound isn't ready in time it is skipped, never played late.

## Layout

| Path | What |
| --- | --- |
| `index.html` | Boot and Welcome screens (pure CSS, paint instantly), the power button after Turn Off, and the desktop shell |
| `css/xp.css` | Luna design tokens (Blue / Olive Green / Silver), window chrome, controls, menus |
| `css/shell.css`, `js/shell.js` | Boot, log on/off, desktop icons, taskbar, Start menu, power, BSOD, screen saver |
| `css/apps.css`, `js/apps.js` | Explorer, About Me, Contact Me, Properties, Add or Remove Programs (skills), Notepad, cmd, Display/Sounds/System, Run, Help, Calculator (loaded in the background during boot) |
| `js/core.js` | Window manager, menus, message boxes, balloon tips, sound loader, secrets tracker |
| `js/games/` + `css/snake.css`, `css/minefield.css` | Snake and Minefield (each loads the first time it's opened) |
| `js/lqip.js` | Tiny wallpaper previews (generated by `tools/build_assets.py`) |
| `assets/` | Everything the site loads: web-sized icons, wallpapers (WebP + AVIF), pictures and sounds |
| `sources/` | Original files the assets are built from (never loaded or deployed) |
| `tools/` | `build.mjs` (production build), `sw.js` (service worker template), `build_assets.py` (icons, wallpapers, pictures), `build_sounds.py` (MP3s) |
| `vercel.json`, `package.json` | Vercel build settings and cache headers; esbuild (the minifier) is the only dependency, build-time only |
| `og.jpg` | The picture shown when the link is shared (LinkedIn, WhatsApp, Slack…) |

The large originals in `Windows XP Icons/`, `icons/` and `name*.png` are also only build inputs;
the site never loads them. To use another icon: add it to `ICONS` in `tools/build_assets.py` and run
`python tools/build_assets.py`.

## Handy URLs

- `?boot=0` skips the boot and Welcome screens.
- `?open=about` (or any app id / folder path such as `/My Computer`) opens something after log on.

## License

© 2025 to 2026 Urranki Nikhil. **All rights reserved**: this repository is public to show the
work, but it is not open source. See [LICENSE](LICENSE). Third-party material and who made it:
[CREDITS.md](CREDITS.md). On the site, Terms of Use, Privacy and Credits are in Help and Support >
Terms and Privacy.

Fan-made tribute; not affiliated with Microsoft. Windows and Windows XP are trademarks of
Microsoft Corporation.
