"""目への負担の目安を画像から測る。使い方: python3 tools/eye.py <画像の名前>...
 平均の明るさ: 画面全体が出す光（白い画面を 100 とする）
 青い光: 青の成分だけの平均（同じく白を 100）
 線の込み具合: となりの画素と明暗がはっきり変わる所（比 1.3 以上）の割合。高いほど、ちらついて見えやすい"""
import sys, numpy as np
from PIL import Image
def eye(path):
    a = np.asarray(Image.open(path).convert('RGB')) / 255; a = a[:-36]  # 下端の出典は除く
    l = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4); y = l @ [0.2126, 0.7152, 0.0722] + 0.05
    r = lambda p, q: np.maximum(p, q) / np.minimum(p, q)
    e = np.zeros(y.shape, bool); e[:, 1:] |= r(y[:, 1:], y[:, :-1]) > 1.3; e[1:] |= r(y[1:], y[:-1]) > 1.3
    return (y.mean() - 0.05) * 100, l[..., 2].mean() * 100, e.mean() * 100
if __name__ == '__main__':
    for n in sys.argv[1:]: print(n, *(f'{v:.1f}' for v in eye(f'shots/{n}.png')))
