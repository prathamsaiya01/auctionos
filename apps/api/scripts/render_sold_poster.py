#!/usr/bin/env python3
"""
Deterministic 1199x1312 SOLD Poster Renderer anchored to the approved Canva design
(ID: DAHcZqenrLs, Official Link: https://canva.link/n3z1yc4aqewaim7).
Preserves the exact Canva border, GKUG + AuctionOS branding, crimson/gold/teal brushstrokes,
crown, laurel wreaths, batter illustration, Gateway of India, and the player's original photo
background inside the tilted Polaroid frame.
"""
import argparse
import io
import json
import os
import sys
import urllib.parse
import urllib.request
from PIL import Image, ImageDraw, ImageFont

FONT_SERIF_BOLD = r"C:\Windows\Fonts\georgiab.ttf"
FONT_SANS_BLACK_ITALIC = r"C:\Windows\Fonts\seguibli.ttf"
FONT_SANS_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"

# Fallback font paths for Linux/macOS environments
for candidate in (FONT_SERIF_BOLD, "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"):
    if os.path.exists(candidate):
        FONT_SERIF_BOLD = candidate
        break
for candidate in (FONT_SANS_BLACK_ITALIC, "/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf"):
    if os.path.exists(candidate):
        FONT_SANS_BLACK_ITALIC = candidate
        break
for candidate in (FONT_SANS_BOLD, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
    if os.path.exists(candidate):
        FONT_SANS_BOLD = candidate
        break


def format_inr(amount: int) -> str:
    s = str(int(round(amount)))
    if len(s) <= 3:
        return f"₹{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    return "₹" + ",".join(reversed(groups)) + "," + last3


def load_image_from_source(src: str | None, web_public_dir: str) -> Image.Image | None:
    if not src:
        return None
    src = src.strip()
    try:
        # Unwrap same-origin media-proxy URLs when passed directly
        if "/api/media-proxy" in src and "url=" in src:
            parsed = urllib.parse.urlparse(src)
            qs = urllib.parse.parse_qs(parsed.query)
            if qs.get("url") and qs["url"][0]:
                src = qs["url"][0].strip()

        # Map localhost/public relative paths cleanly to disk first
        for prefix in ("http://localhost:3000/", "https://localhost:3000/", "/"):
            if src.startswith(prefix) and not src.startswith("//"):
                rel = src[len(prefix):].lstrip("/")
                local_path = os.path.join(web_public_dir, rel.replace("/", os.sep))
                if os.path.isfile(local_path):
                    return Image.open(local_path).convert("RGBA")

        if os.path.isfile(src):
            return Image.open(src).convert("RGBA")

        if src.startswith("http://") or src.startswith("https://"):
            req = urllib.request.Request(
                src,
                headers={"User-Agent": "AuctionOS-PosterRenderer/1.0"}
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = resp.read()
                return Image.open(io.BytesIO(data)).convert("RGBA")
    except Exception:
        return None
    return None


def draw_fallback_portrait(width: int, height: int, name: str, team_color: str) -> Image.Image:
    card = Image.new("RGBA", (width, height), (28, 38, 58, 255))
    d = ImageDraw.Draw(card)
    # Subtle warm studio gradient
    for y in range(height):
        t = y / max(1, height - 1)
        r = int(22 + t * 24)
        g = int(32 + t * 28)
        b = int(56 + t * 32)
        d.line([(0, y), (width, y)], fill=(r, g, b, 255))
    initials = "".join([w[0] for w in name.split()[:2] if w]).upper() or "CR"
    font = ImageFont.truetype(FONT_SERIF_BOLD, 128)
    bbox = d.textbbox((0, 0), initials, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((width - tw) // 2, (height - th) // 2 - 20), initials, font=font, fill=(249, 233, 184, 240))
    return card


def draw_team_shield_badge(abbr: str, hex_color: str, size: tuple[int, int] = (128, 152)) -> Image.Image:
    w, h = size
    shield = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(shield)

    c_hex = (hex_color or "#2563EB").lstrip("#")
    if len(c_hex) == 3:
        c_hex = "".join([ch * 2 for ch in c_hex])
    try:
        cr, cg, cb = int(c_hex[0:2], 16), int(c_hex[2:4], 16), int(c_hex[4:6], 16)
    except Exception:
        cr, cg, cb = 37, 99, 235

    pts = [
        (w * 0.50, h * 0.04),
        (w * 0.90, h * 0.16),
        (w * 0.88, h * 0.58),
        (w * 0.68, h * 0.84),
        (w * 0.50, h * 0.96),
        (w * 0.32, h * 0.84),
        (w * 0.12, h * 0.58),
        (w * 0.10, h * 0.16),
    ]
    d.polygon(pts, fill=(cr, cg, cb, 255), outline=(249, 233, 184, 255), width=4)
    inner = [
        (w * 0.50, h * 0.11),
        (w * 0.82, h * 0.21),
        (w * 0.80, h * 0.56),
        (w * 0.64, h * 0.78),
        (w * 0.50, h * 0.88),
        (w * 0.36, h * 0.78),
        (w * 0.20, h * 0.56),
        (w * 0.18, h * 0.21),
    ]
    d.polygon(inner, outline=(255, 255, 255, 110), width=2)

    label = (abbr or "WIN").upper()[:4]
    f_size = 34 if len(label) <= 3 else 27
    font = ImageFont.truetype(FONT_SANS_BOLD, f_size)
    tb = d.textbbox((0, 0), label, font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    d.text(((w - tw) / 2 - tb[0], h * 0.52 - th / 2 - tb[1]), label, font=font, fill=(255, 255, 255, 255))
    return shield


def wrap_two_lines(text: str, font_path: str, max_width: int, start_size: int, min_size: int) -> tuple[list[str], ImageFont.FreeTypeFont]:
    words = [w for w in text.strip().split() if w]
    if not words:
        words = ["PLAYER"]
    probe = ImageDraw.Draw(Image.new("RGBA", (10, 10)))

    for sz in range(start_size, min_size - 1, -4):
        font = ImageFont.truetype(font_path, sz)
        if len(words) == 1:
            bbox = probe.textbbox((0, 0), words[0], font=font)
            if bbox[2] - bbox[0] <= max_width:
                return [words[0]], font
        else:
            # Try best balanced 2-line split
            best_split = None
            best_max_w = 10**9
            for idx in range(1, len(words)):
                l1 = " ".join(words[:idx])
                l2 = " ".join(words[idx:])
                w1 = probe.textbbox((0, 0), l1, font=font)[2]
                w2 = probe.textbbox((0, 0), l2, font=font)[2]
                mw = max(w1, w2)
                if mw < best_max_w:
                    best_max_w = mw
                    best_split = [l1, l2]
            if best_split and best_max_w <= max_width:
                return best_split, font

    font = ImageFont.truetype(font_path, min_size)
    if len(words) == 1:
        return [words[0]], font
    mid = max(1, len(words) // 2)
    return [" ".join(words[:mid]), " ".join(words[mid:])], font


def render_poster(data: dict, base_plate_path: str, web_public_dir: str, output_path: str) -> None:
    base_plate = Image.open(base_plate_path).convert("RGBA")
    W, H = base_plate.size  # 1199 x 1312

    canvas = Image.new("RGBA", (W, H), (244, 237, 222, 255))

    # 1. Place player portrait (with original background preserved!) inside tilted Polaroid window
    # Polaroid quad lies inside x=[98..522], y=[475..1015], tilted -5.4 deg
    box_w, box_h = 435, 550
    portrait = load_image_from_source(data.get("playerPhotoUrl"), web_public_dir)
    if portrait is None:
        portrait = draw_fallback_portrait(box_w, box_h, data.get("playerName", "Player"), data.get("winningTeamColor") or "#2563EB")
    else:
        # Cover-fit preserving aspect ratio without distorting subject
        pw, ph = portrait.size
        scale = max(box_w / pw, box_h / ph)
        nw, nh = int(round(pw * scale)), int(round(ph * scale))
        portrait = portrait.resize((nw, nh), Image.Resampling.LANCZOS)
        left = (nw - box_w) // 2
        top = max(0, int((nh - box_h) * 0.22))  # keep head/face nicely framed near upper third
        if top + box_h > nh:
            top = max(0, nh - box_h)
        portrait = portrait.crop((left, top, left + box_w, top + box_h))

    rotated_portrait = portrait.rotate(5.4, resample=Image.Resampling.BICUBIC, expand=True)
    px = 310 - rotated_portrait.width // 2
    py = 748 - rotated_portrait.height // 2
    canvas.paste(rotated_portrait, (px, py), rotated_portrait)

    # 2. Composite Canva Master Base Plate cleanly over the portrait window
    canvas = Image.alpha_composite(canvas, base_plate)

    template_variant = str(data.get("templateVariant") or "REGULAR").strip().upper()
    is_marquee = template_variant == "MARQUEE"

    # 3. Auction Category badge centered cleanly on the gold painterly dab (tilted +4.5 deg)
    # Regular SOLD and RETAINED posters share the Regular Sold template & gold dab;
    # Marquee Player Cards preserve the built-in MARQUEE STAMP artwork instead of a gold dab.
    cat = (data.get("playerCategory") or "").strip().upper()
    if cat and not is_marquee:
        cat_font = ImageFont.truetype(FONT_SANS_BOLD, 25)
        cat_layer = Image.new("RGBA", (270, 64), (0, 0, 0, 0))
        cd = ImageDraw.Draw(cat_layer)
        cb = cd.textbbox((0, 0), cat, font=cat_font)
        cw, ch = cb[2] - cb[0], cb[3] - cb[1]
        cd.text(((270 - cw) / 2 - cb[0], (64 - ch) / 2 - cb[1]), cat, font=cat_font, fill=(84, 13, 13, 255))
        rot_cat = cat_layer.rotate(4.5, resample=Image.Resampling.BICUBIC, expand=True)
        canvas.paste(rot_cat, (786 - rot_cat.width // 2, 512 - rot_cat.height // 2), rot_cat)

    # 4. Player Name in cream-gold uppercase serif rotated +4.9 deg around crimson center
    # On Marquee cards, keep name cleanly above the MARQUEE STAMP badge (y <= 660).
    player_name = (data.get("playerName") or "PLAYER").strip().upper()
    name_layer_h = 190 if is_marquee else 260
    name_center_y = 568 if is_marquee else 656
    lines, p_font = wrap_two_lines(
        player_name,
        FONT_SERIF_BOLD,
        max_width=450,
        start_size=80 if is_marquee else 92,
        min_size=46 if is_marquee else 52,
    )
    name_layer = Image.new("RGBA", (540, name_layer_h), (0, 0, 0, 0))
    nd = ImageDraw.Draw(name_layer)
    line_heights = []
    for l in lines:
        b = nd.textbbox((0, 0), l, font=p_font)
        line_heights.append((b[2] - b[0], b[3] - b[1], b[0], b[1]))
    gap = 10 if is_marquee else 12
    total_h = sum(h for _, h, _, _ in line_heights) + gap * (len(lines) - 1)
    cur_y = (name_layer_h - total_h) / 2
    for idx, l in enumerate(lines):
        lw, lh, bx, by = line_heights[idx]
        lx = (540 - lw) / 2 - bx
        ly = cur_y - by
        nd.text((lx + 3, ly + 4), l, font=p_font, fill=(40, 6, 6, 175))
        nd.text((lx, ly), l, font=p_font, fill=(249, 233, 184, 255))
        cur_y += lh + gap

    rot_name = name_layer.rotate(4.92, resample=Image.Resampling.BICUBIC, expand=True)
    canvas.paste(rot_name, (820 - rot_name.width // 2, name_center_y - rot_name.height // 2), rot_name)

    # 5. Winning Franchise Logo inside left wreath slot (x=618..748, y=868..1018)
    team_logo = load_image_from_source(data.get("winningTeamLogoUrl"), web_public_dir)
    if team_logo is not None:
        team_logo.thumbnail((130, 144), Image.Resampling.LANCZOS)
        # Apply gentle rounded corners only for fully opaque JPEGs; preserve transparent PNGs intact
        alpha_band = team_logo.getchannel("A")
        min_alpha, _ = alpha_band.getextrema()
        if min_alpha == 255:
            lw, lh = team_logo.size
            rad = min(18, int(min(lw, lh) * 0.14))
            mask = Image.new("L", (lw, lh), 0)
            md = ImageDraw.Draw(mask)
            md.rounded_rectangle([(0, 0), (lw - 1, lh - 1)], radius=rad, fill=255)
            team_logo.putalpha(mask)
        logo_img = team_logo
    else:
        logo_img = draw_team_shield_badge(
            data.get("winningTeamAbbr") or "WIN",
            data.get("winningTeamColor") or "#2563EB",
            (118, 138)
        )
    canvas.paste(logo_img, (682 - logo_img.width // 2, 938 - logo_img.height // 2), logo_img)

    # 6. Winning Franchise Name in bold italic white-cream rotated +2.29 deg around (902, 934)
    team_name = (data.get("winningTeamName") or "FRANCHISE").strip().upper()
    t_lines, t_font = wrap_two_lines(team_name, FONT_SANS_BLACK_ITALIC, max_width=270, start_size=46, min_size=28)
    team_layer = Image.new("RGBA", (320, 150), (0, 0, 0, 0))
    td = ImageDraw.Draw(team_layer)
    t_heights = []
    for l in t_lines:
        b = td.textbbox((0, 0), l, font=t_font)
        t_heights.append((b[2] - b[0], b[3] - b[1], b[0], b[1]))
    t_gap = 8
    t_total_h = sum(h for _, h, _, _ in t_heights) + t_gap * (len(t_lines) - 1)
    cur_y = (150 - t_total_h) / 2
    for idx, l in enumerate(t_lines):
        lw, lh, bx, by = t_heights[idx]
        lx = (320 - lw) / 2 - bx
        ly = cur_y - by
        td.text((lx + 2, ly + 3), l, font=t_font, fill=(5, 20, 35, 185))
        td.text((lx, ly), l, font=t_font, fill=(246, 242, 228, 255))
        cur_y += lh + t_gap

    rot_team = team_layer.rotate(2.29, resample=Image.Resampling.BICUBIC, expand=True)
    canvas.paste(rot_team, (900 - rot_team.width // 2, 936 - rot_team.height // 2), rot_team)

    # 7. Final Sale Price inside bottom crimson medallion (center ~(580, 1185))
    price_str = format_inr(int(data.get("finalPrice") or 0))
    pd = ImageDraw.Draw(canvas)
    for psz in (110, 96, 84, 72):
        p_val_font = ImageFont.truetype(FONT_SERIF_BOLD, psz)
        pb = pd.textbbox((0, 0), price_str, font=p_val_font)
        if pb[2] - pb[0] <= 510:
            break
    pw, ph = pb[2] - pb[0], pb[3] - pb[1]
    px_c = 580 - pw / 2 - pb[0]
    py_c = 1178 - ph / 2 - pb[1]
    pd.text((px_c + 3, py_c + 4), price_str, font=p_val_font, fill=(45, 6, 6, 185))
    pd.text((px_c, py_c), price_str, font=p_val_font, fill=(249, 233, 184, 255))

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    canvas.convert("RGB").save(output_path, format="PNG", optimize=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-json")
    parser.add_argument("--input-file")
    parser.add_argument("--base-plate", required=True)
    parser.add_argument("--web-public", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    if args.input_file:
        with open(args.input_file, "r", encoding="utf-8-sig") as f:
            payload = json.load(f)
    elif args.input_json:
        payload = json.loads(args.input_json)
    else:
        raise ValueError("Provide --input-json or --input-file")

    render_poster(payload, args.base_plate, args.web_public, args.output)
    print(args.output)
