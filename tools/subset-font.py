#!/usr/bin/env python3
"""把站酷庆科黄油体子集化成单个 woff2，供 @font-face 'PopHei' 使用。

用法（先取字体包；包内文件只当数据读）：
  npm pack @fontsource/zcool-qingke-huangyou && tar xzf *.tgz -C <目录>
  python3 -I tools/subset-font.py <目录>/package

字符来源：
  1. src/ 与 index.html、css/ 里出现过的全部字符（一定收录）；
  2. ASCII 与常用中文标点；
  3. 常用汉字：GB2312 一级字表，按 Google Fonts 分片的使用频率从高到低排序。
     先收 3500 字，体积超过 700KB 就退到 2500 字。
依赖：pip install fonttools brotli
"""
import json, os, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT = os.path.join(ROOT, 'assets', 'pophei.woff2')
LIMIT = 700 * 1024
PUNCT = '，。、；：？！…—·「」『』《》〈〉【】（）“”‘’～％＋－×÷＝→←↑↓°★☆●○◆■▲▼№ⅠⅡⅢⅣⅤ　'


def project_chars():
    out, paths = set(), [os.path.join(ROOT, 'index.html')]
    for base in ('src', 'css'):
        for d, _, files in os.walk(os.path.join(ROOT, base)):
            paths += [os.path.join(d, f) for f in files if f.endswith(('.js', '.css', '.html'))]
    for p in paths:
        with open(p, encoding='utf-8') as f:
            out |= set(f.read())
    return {c for c in out if c >= ' '}


def common_hanzi(pkg):
    """GB2312 一级汉字 3755 个，按字体分片（编号越大越常用）排序。"""
    level1 = []
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try: level1.append(bytes([hi, lo]).decode('gb2312'))
            except UnicodeDecodeError: pass
    rank = {}
    with open(os.path.join(pkg, 'unicode.json'), encoding='utf-8') as f:
        for key, ranges in json.load(f).items():
            m = re.fullmatch(r'\[(\d+)\]', key)
            if not m: continue
            for r in ranges.replace('U+', '').split(','):
                a, _, b = r.partition('-')
                for cp in range(int(a, 16), int(b or a, 16) + 1): rank[cp] = int(m[1])
    return sorted(level1, key=lambda c: -rank.get(ord(c), 0))


def build(src, chars):
    font = TTFont(src)
    opt = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'palt'], hinting=False, desubroutinize=True, notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
    s = subset.Subsetter(opt); s.populate(unicodes=[ord(c) for c in chars]); s.subset(font)
    font.flavor = 'woff2'; font.save(OUT)
    return os.path.getsize(OUT), set(font.getBestCmap())


def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    pkg = sys.argv[1]
    src = os.path.join(pkg, 'files', 'zcool-qingke-huangyou-chinese-simplified-400-normal.woff2')
    must = project_chars() | {chr(c) for c in range(32, 127)} | set(PUNCT)
    common = common_hanzi(pkg)
    for n in (3500, 2500):
        size, have = build(src, must | set(common[:n]))
        print(f'常用 {n} 字：{size / 1024:.0f} KB，共 {len(have)} 个字形')
        if size <= LIMIT: break
    lack = sorted(c for c in must if ord(c) not in have and not c.isspace())
    if lack: print('字体本身缺字（会回退到系统字体）：', ''.join(lack))


main()
