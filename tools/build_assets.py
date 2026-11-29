"""Generate web-sized assets from the large source images in this repo.

The source icons in "Windows XP Icons/" are 1024x1024 PNGs (150-680 KB each) but
are displayed at 16-48px. This script writes small WebP copies that the site
actually loads, plus compressed wallpapers and the account pictures.

Usage (from the repo root):
    python tools/build_assets.py               # everything
    python tools/build_assets.py --wallpapers  # just the wallpapers + js/lqip.js

To use another icon from "Windows XP Icons/", add it to ICONS below and re-run.
"""

import base64
import io
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_ICONS = ROOT / "Windows XP Icons"
OUT = ROOT / "assets"

# slug -> source file name (without .png) in "Windows XP Icons/"
ICONS = {
    "my-computer": "My Computer",
    "my-documents": "My Documents",
    "recycle-empty": "Recycle Bin (empty)",
    "recycle-full": "Recycle Bin (full)",
    "network-places": "My Network Places",
    "ie": "Internet Explorer 6",
    "cmd": "Command Prompt",
    "notepad": "Notepad",
    "calculator": "Calculator",
    "control-panel": "Control Panel",
    "display": "Display Properties",
    "help": "Help and Support",
    "search": "Search",
    "run": "Run",
    "logoff": "Logout",
    "power": "Power",
    "restart": "Restart",
    "standby": "Standby",
    "folder": "Folder Closed",
    "folder-open": "Folder Opened",
    "txt": "TXT",
    "text-doc": "Generic Text Document",
    "jpg": "JPG",
    "html": "HTML",
    "url": "URL",
    "internet-shortcut": "Internet Shortcut",
    "email": "Email",
    "outlook": "Outlook Express",
    "new-mail": "OE Create Mail",
    "send-mail": "OE Send",
    "speech": "Speech",
    "my-pictures": "My Pictures",
    "my-music": "My Music",
    "my-videos": "My Videos",
    "local-disk": "Local Disk",
    "removable": "Removable Media",
    "cdrom": "CD-ROM",
    "floppy": "Floppy Disk",
    "workgroup": "Workgroup",
    "entire-network": "Entire Network",
    "back": "Back",
    "forward": "Forward",
    "up": "Up",
    "folder-view": "Folder View",
    "go": "Go",
    "add-programs": "Add New Programs",
    "change-programs": "Change or Remove Programs",
    "windows-components": "Add or Remove Windows Components",
    "system-properties": "System Properties",
    "audio": "Audio Devices",
    "volume": "Volume",
    "mute": "Mute",
    "date-time": "Date and Time",
    "user-accounts": "User Accounts",
    "appearance": "Appearance",
    "theme": "Theme",
    "error": "Critical",
    "warning": "Alert",
    "important": "Important",
    "info": "Information",
    "question": "Question",
    "programs": "Programs",
    "program-group": "Start Menu Programs",
    "show-desktop": "Desktop",
    "tour": "Tour XP",
    "media-player": "Windows Media Player 10",
    "paint": "Paint",
    "wordpad": "Wordpad",
    "task-manager": "Task Manager",
    "regedit": "Registry Editor",
    "network": "Network Connection",
    "security": "Security Center",
    "windows-update": "Windows Update",
    "delete": "Delete",
    "properties": "Properties",
    "recent": "Recent Documents",
    "printers": "Printers and Faxes",
    "key": "Key",
    "lock": "Lock",
    "switch-user": "Switch User",
    "zip": "Zip folder",
    "dll": "DLL",
    "bat": "BAT",
    "game-controller": "Game Controller",
    "chip": "Chip",
    "performance": "Performance",
    "tip": "Tip of the day",
    "success": "Success",
    "messenger": "MSN Messenger",
    "document": "Generic Document",
    "briefcase": "Briefcase",
    "favorites": "Favorites",
    "app-window": "Application Window",
    "explorer": "Explorer",
    "prohibited": "Prohibited",
    "setup": "Setup",
    "wizard": "Wizard",
    "shared-folder": "Shared Folder",
    "phone": "Phone",
    "checklist": "Checklist",
    "certificate": "Certificate",
    "sharing": "Sharing Hand",
    "network-folder": "Network Folder",
    "disk-cleanup": "Disk Cleanup",
    "system-info": "System Information",
    "taskbar-settings": "Taskbar and Start Menu",
    "folder-options": "Folder Options",
    "keyboard": "Keyboard",
    "mouse": "Mouse",
    "network-internet": "Network and Internet",
    "printers-hardware": "Printers and Hardware",
    "accessibility": "Accessibility",
    "power-options": "Power Options",
    "document-search": "Document Search",
    "search-results": "Search Results",
    "tiles-view": "Tile View",
    "icons-view": "Icon View",
    "details-view": "Detail View",
    "journal": "Journal Note",
    "sticky": "StickyNotes",
    "webcam": "Webcam",
    "mp3": "MP3 player",
    "generic-audio": "Generic Audio",
    "copy": "Copy",
    "paste": "Paste",
    "cut": "Cut",
    "undo": "Undo",
    "rename": "Rename",
    "new-folder": "New Folder",
    "move-to": "Move to folder",
    "skills": "XPSP3RES Unknown 1",
    "fonts": "Fonts",
    "regional": "Regional Settings",
    "scheduled": "Scheduled Tasks",
    "hibernate": "Hibernate",
    "magnifier": "Magnifier",
    "packager": "Packager",
    "info-bar": "Information Bar",
    "security-alert": "Security Alert",
    "exit": "Exit",
}

# Wallpapers: slug -> (landscape source or None, portrait source or None)
WALLPAPERS = {
    "bliss": ("icons/Bliss.jpg", "icons/Bliss (1200x1920).jpg"),
    "autumn": ("icons/Autumn (3840x2160).jpg", "icons/Autumn (1200x1920).jpg"),
    "azul": ("icons/Azul (3840x2160).jpg", "icons/Azul (1200x1920).jpg"),
    "ascent": (None, "icons/Ascent (1200x1920).jpg"),
    "stonehenge": ("icons/Stonehenge (Getty Images Rescan).jpg", None),
    "tulips": ("icons/Tulips.jpg", None),
}


def save_webp(im: Image.Image, path: Path, quality: int = 82, lossless: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=quality, method=6, lossless=lossless)


def save_photo(im: Image.Image, path: Path, quality: int) -> None:
    """A wallpaper as WebP (works everywhere) plus AVIF beside it.

    AVIF at quality 50 is about a third smaller than these WebPs and measures
    sharper (higher PSNR), so browsers that support it get it (see
    wallpaperUrl in js/shell.js).
    """
    save_webp(im, path, quality=quality)
    im.save(path.with_suffix(".avif"), "AVIF", quality=50, speed=2)


def lqip(im: Image.Image, w: int, h: int) -> str:
    """A ~200-byte preview, inlined in the page and shown blurred until the photo arrives."""
    buf = io.BytesIO()
    cover(im, w, h).save(buf, "WEBP", quality=40, method=6)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def trim(im: Image.Image) -> Image.Image:
    """Crop transparent padding so small sizes keep detail, then re-pad to square."""
    bbox = im.getbbox()
    if not bbox:
        return im
    im = im.crop(bbox)
    side = max(im.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return canvas


def build_icons() -> None:
    for slug, name in ICONS.items():
        src = SRC_ICONS / f"{name}.png"
        im = trim(Image.open(src).convert("RGBA"))
        for size in (32, 96):
            out = im.resize((size, size), Image.LANCZOS)
            save_webp(out, OUT / "icons" / str(size) / f"{slug}.webp", quality=90)
    print(f"icons: {len(ICONS)} x 2 sizes")


def cover(im: Image.Image, w: int, h: int) -> Image.Image:
    scale = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    left = (im.width - w) // 2
    top = (im.height - h) // 2
    return im.crop((left, top, left + w, top + h))


def build_wallpapers() -> None:
    # Two sizes per orientation; the site picks the smallest that looks sharp on
    # the visitor's screen, and always the small one on slow connections.
    #   <slug>.webp|avif 1920x1200 · <slug>-1280.webp|avif 1280x800
    #   <slug>-portrait.webp|avif 1080x1728 · <slug>-portrait-720.webp|avif 720x1152
    previews = {}
    for slug, (land, port) in WALLPAPERS.items():
        if land:
            im = Image.open(ROOT / land).convert("RGB")
            save_photo(cover(im, 1920, 1200), OUT / "wallpapers" / f"{slug}.webp", quality=78)
            save_photo(cover(im, 1280, 800), OUT / "wallpapers" / f"{slug}-1280.webp", quality=76)
            save_webp(cover(im, 160, 100), OUT / "wallpapers" / "thumbs" / f"{slug}.webp", quality=80)
            previews[slug] = lqip(im, 24, 15)
        if port:
            im = Image.open(ROOT / port).convert("RGB")
            save_photo(cover(im, 1080, 1728), OUT / "wallpapers" / f"{slug}-portrait.webp", quality=76)
            save_photo(cover(im, 720, 1152), OUT / "wallpapers" / f"{slug}-portrait-720.webp", quality=74)
            previews[f"{slug}-portrait"] = lqip(im, 12, 19)
            if not land:
                # Landscape fallback built from the portrait source.
                save_photo(cover(im, 1200, 750), OUT / "wallpapers" / f"{slug}.webp", quality=80)
                save_photo(cover(im, 1200, 750), OUT / "wallpapers" / f"{slug}-1280.webp", quality=76)
                save_webp(cover(im, 160, 100), OUT / "wallpapers" / "thumbs" / f"{slug}.webp", quality=80)
                previews[slug] = lqip(im, 24, 15)
    lines = [
        "// Generated by tools/build_assets.py (python tools/build_assets.py --wallpapers). Do not edit.",
        "// A tiny preview of each wallpaper: shown blurred the moment the desktop appears,",
        "// then the full photo fades in over it once downloaded.",
        "(window.XP = window.XP || {}).lqip = {",
        *[f"  '{k}': '{v}'," for k, v in previews.items()],
        "};",
        "",
    ]
    (ROOT / "js" / "lqip.js").write_bytes("\r\n".join(lines).encode("utf-8"))
    print(f"wallpapers: {len(WALLPAPERS)} (webp + avif), previews: {sum(len(v) for v in previews.values())} bytes")


def build_images() -> None:
    img = OUT / "img"
    avatar = Image.open(ROOT / "name1.png").convert("RGBA")
    # Square crop focused on the cat's face (right side of the source image).
    w, h = avatar.size
    side = min(w, h)
    avatar = avatar.crop((w - side, (h - side) // 2, w, (h - side) // 2 + side))
    bg = Image.new("RGBA", avatar.size, (255, 255, 255, 255))
    bg.alpha_composite(avatar)
    save_webp(bg.convert("RGB").resize((128, 128), Image.LANCZOS), img / "avatar.webp", quality=85)

    shocked = Image.open(ROOT / "name.png").convert("RGBA")
    w, h = shocked.size
    side = min(w, h)
    shocked = shocked.crop(((w - side) // 2, 0, (w - side) // 2 + side, side))
    bg = Image.new("RGBA", shocked.size, (255, 255, 255, 255))
    bg.alpha_composite(shocked)
    save_webp(bg.convert("RGB").resize((128, 128), Image.LANCZOS), img / "avatar-shocked.webp", quality=85)

    # Viewer-sized copies for "My Pictures".
    for src, out in (("name1.png", "cat-thumbs-up.webp"), ("name.png", "cat-shocked.webp")):
        im = Image.open(ROOT / src).convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg.convert("RGB")
        im.thumbnail((720, 720), Image.LANCZOS)
        save_webp(im, img / out, quality=82)

    logo = trim(Image.open(ROOT / "icons" / "logo.png").convert("RGBA"))
    save_webp(logo.resize((256, 256), Image.LANCZOS), img / "logo.webp", quality=90)
    save_webp(logo.resize((160, 160), Image.LANCZOS), img / "logo-160.webp", quality=88)
    save_webp(logo.resize((48, 48), Image.LANCZOS), img / "logo-48.webp", quality=92)
    logo.resize((32, 32), Image.LANCZOS).save(ROOT / "favicon.png", optimize=True)
    print("images: avatar, avatar-shocked, logo, favicon")


if __name__ == "__main__":
    if "--wallpapers" in sys.argv:
        build_wallpapers()
    else:
        build_icons()
        build_wallpapers()
        build_images()
