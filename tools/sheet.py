import sys
from PIL import Image
out, cols, *n = sys.argv[1:]; cols = int(cols); im = [Image.open(f'shots/{k}.png').convert('RGB') for k in n]; w, h = 800, 600
W = Image.new('RGB', (cols * w + (cols - 1) * 8, -(-len(im) // cols) * (h + 8) - 8), '#888')
for i, m in enumerate(im): W.paste(m.resize((w, h), Image.LANCZOS), (i % cols * (w + 8), i // cols * (h + 8)))
W.save(out)
