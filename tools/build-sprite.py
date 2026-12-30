"""地図の記号（番号標識・信号・駅など）を SVG から 1 枚の画像にまとめる。自分で描いたもので、外の画像は使わない"""
import io, json, math
from PIL import Image
from playwright.sync_api import sync_playwright
def svg(w, h, body): return w, h, f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>'
def box(c, line, body, r=4): return svg(22, 22, f'<rect x="1" y="1" width="20" height="20" rx="{r}" fill="{c}" stroke="{line}" stroke-width="1.5"/>{body}')
# 国道: 角の丸い逆三角形、県道: 六角形、高速: 緑の横長。夜は同じ形で暗くする
def shields(sfx, nat, pref, exp, line):
    tri = 'M8 2.2H28Q35 2.2 32.4 8.4L23.6 27Q18 34.5 12.4 27L3.6 8.4Q1 2.2 8 2.2Z'
    hexa = 'M10.5 1.8H27.5L36 14L27.5 26.2H10.5L2 14Z'
    return {f'nat{sfx}': svg(36, 33, f'<path d="{tri}" fill="{nat}" stroke="{line}" stroke-width="2"/>'),
            f'pref{sfx}': svg(38, 28, f'<path d="{hexa}" fill="{pref}" stroke="{line}" stroke-width="2"/>'),
            f'exp{sfx}': svg(36, 22, f'<rect x="1" y="1" width="34" height="20" rx="3" fill="{exp}" stroke="{line}" stroke-width="2"/>')}
def marks(sfx, plate, line, ink, red, yel, grn, blue):
    P = lambda b, c=plate: box(c, line, b)
    return {
        f'signal{sfx}': svg(26, 12, f'<rect x=".75" y=".75" width="24.5" height="10.5" rx="5.25" fill="{ink}" stroke="{plate}" stroke-width="1.5"/><circle cx="6.4" cy="6" r="2.6" fill="{grn}"/><circle cx="13" cy="6" r="2.6" fill="{yel}"/><circle cx="19.6" cy="6" r="2.6" fill="{red}"/>'),
        f'stop{sfx}': svg(20, 18, f'<path d="M2 1.5H18L10 16Z" fill="{red}" stroke="{plate}" stroke-width="1.5" stroke-linejoin="round"/>'),
        f'crossing{sfx}': svg(20, 20, f'<path d="M10 1L19 10L10 19L1 10Z" fill="{yel}" stroke="{ink}" stroke-width="1.2"/><path d="M6.5 6.5L13.5 13.5M13.5 6.5L6.5 13.5" stroke="{ink}" stroke-width="2"/>'),
        f'station{sfx}': P(f'<rect x="6" y="4.5" width="10" height="10" rx="2" fill="none" stroke="{plate}" stroke-width="1.8"/><path d="M6 10H16M8 17.5L9.5 14.8M14 17.5L12.5 14.8" stroke="{plate}" stroke-width="1.6" fill="none"/>', blue),
        f'fuel{sfx}': P(f'<path d="M5.5 17V6Q5.5 5 6.5 5H11.5Q12.5 5 12.5 6V17ZM12.5 9H14.5V14.5Q14.5 15.5 15.5 15.5T16.5 14.5V8L14.5 6" fill="none" stroke="{ink}" stroke-width="1.5"/><path d="M7.5 8.5H10.5" stroke="{ink}" stroke-width="1.8"/>'),
        f'parking{sfx}': P(f'<path d="M8.5 17V5.5H12Q15 5.5 15 8.7T12 12H8.5" fill="none" stroke="{ink}" stroke-width="2"/>'),
        f'store{sfx}': P(f'<path d="M5 9L6.2 5.5H15.8L17 9V9.5H5ZM6 10V16.5H16V10M9.5 16.5V12.5H12.5V16.5" fill="none" stroke="{ink}" stroke-width="1.4"/>'),
        f'hospital{sfx}': P(f'<path d="M11 5.5V16.5M5.5 11H16.5" stroke="{red}" stroke-width="2.6"/>'),
        f'public{sfx}': P(f'<path d="M5 9L11 5.5L17 9ZM6.5 10V15M9.5 10V15M12.5 10V15M15.5 10V15M5 16.5H17" fill="none" stroke="{ink}" stroke-width="1.4"/>'),
        f'oneway{sfx}': svg(18, 10, f'<path d="M1 5H15M11 1.5L15.5 5L11 8.5" fill="none" stroke="{blue}" stroke-width="1.8"/>'),
    }
icons = {**shields('', '#2A5A9E', '#2A5A9E', '#3B7A57', '#FFFFFF'), **shields('-n', '#2F4A6B', '#2F4A6B', '#335A45', '#A9A79F'),
         **marks('', '#FBFAF6', '#7D7A72', '#4A4944', '#B4483B', '#D9A93C', '#4C8E66', '#4A6FA5'),
         **marks('-n', '#3A3C3D', '#85837C', '#D0CCC1', '#B9695C', '#B9974D', '#6C9A7D', '#7F98B8'),
         'me': svg(40, 40, '<circle cx="20" cy="20" r="18.5" fill="#FFFFFF" stroke="#10218B" stroke-width="2"/><path d="M20 7L30 30L20 25L10 30Z" fill="#10218B"/>'),
         'me-n': svg(40, 40, '<circle cx="20" cy="20" r="18.5" fill="#1D2023" stroke="#F0C180" stroke-width="2"/><path d="M20 7L30 30L20 25L10 30Z" fill="#F0C180"/>')}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for px, sfx in ((1, ''), (2, '@2x')):
        pg = b.new_page(device_scale_factor=px); x = y = row = 0; W = 256; pos = {}; ims = []
        for k, (w, h, s) in icons.items():
            pg.set_content(f'<body style="margin:0">{s}</body>')
            im = Image.open(io.BytesIO(pg.screenshot(omit_background=True, clip=dict(x=0, y=0, width=w, height=h))))
            if x + w + 2 > W: x, y, row = 0, y + row + 2, 0
            pos[k] = dict(x=x * px, y=y * px, width=w * px, height=h * px, pixelRatio=px); ims.append((im, x * px, y * px)); x += w + 2; row = max(row, h)
        out = Image.new('RGBA', (W * px, (y + row) * px))
        for im, a, c in ims: out.paste(im, (a, c))
        out.save(f'assets/sprite{sfx}.png'); json.dump(pos, open(f'assets/sprite{sfx}.json', 'w'))
    b.close()
print(len(icons), '個')
