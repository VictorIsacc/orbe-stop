from pathlib import Path
import os

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "public" / "assets"
FONTS = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
CREAM = "#fff1d4"
GOLD = "#ffe1a0"

def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)

def shield():
    image = Image.new("RGBA", (1024, 1024))
    draw = ImageDraw.Draw(image)
    draw.polygon([(306, 28), (718, 28), (996, 306), (996, 718),
                  (718, 996), (306, 996), (28, 718), (28, 306)], fill="#851e1c")
    draw.polygon([(326, 64), (698, 64), (960, 326), (960, 698),
                  (698, 960), (326, 960), (64, 698), (64, 326)],
                 fill="#c3342e", outline=CREAM, width=21)
    draw.rounded_rectangle((318, 321, 706, 334), 6, fill=CREAM)
    draw.text((512, 485), "STOP", font=font("arialbd.ttf", 240), fill="#fff8eb", anchor="mm")
    draw.text((512, 664), "Orbe Technology Company", font=font("arialbd.ttf", 47), fill=GOLD, anchor="mm")
    draw.text((512, 730), "By Vigabar", font=font("ariali.ttf", 47), fill=CREAM, anchor="mm")
    return image

art = shield()
for name, size in (("icon-192", 192), ("icon-512", 512)):
    art.resize((size, size), Image.Resampling.LANCZOS).save(ASSETS / f"{name}.png")

for name, size, inset in (("icon-maskable", 512, 104), ("apple-touch", 180, 15)):
    image = Image.new("RGBA", (size, size), "#202832")
    image.alpha_composite(art.resize((size - 2 * inset,) * 2, Image.Resampling.LANCZOS), (inset, inset))
    image.convert("RGB").save(ASSETS / f"{name}.png")

image = Image.new("RGB", (1200, 630), "#202832")
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((42, 42, 1158, 588), 34, outline="#4f5b62", width=3)
icon = art.resize((374, 374), Image.Resampling.LANCZOS)
image.paste(icon, (712, 128), icon)
draw.text((114, 180), "STOP", font=font("arialbd.ttf", 144), fill="#fff8eb")
draw.text((118, 347), "Orbe Technology Company", font=font("arialbd.ttf", 38), fill=GOLD)
draw.text((118, 404), "By Vigabar", font=font("ariali.ttf", 31), fill=CREAM)
image.save(ASSETS / "share.png")
