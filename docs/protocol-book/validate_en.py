# Check UK edition files against their Hebrew source (TRANSLATION-GUIDE.md).
# python3 -I validate_en.py [files...]   (default: every file in protocols-en/ and foundations-en/)
import json, re, sys, glob, os
def shape(x):
    if isinstance(x, dict): return [(k, shape(v)) for k, v in x.items()]
    if isinstance(x, list): return [shape(v) for v in x]
    return type(x).__name__
def strings(x, path=''):
    if isinstance(x, dict):
        for k, v in x.items(): yield from strings(v, f'{path}.{k}')
    elif isinstance(x, list):
        for i, v in enumerate(x): yield from strings(v, f'{path}[{i}]')
    elif isinstance(x, str): yield path, x
files = sys.argv[1:] or sorted(glob.glob('protocols-en/*.json') + glob.glob('foundations-en/*.json'))
bad = 0
for f in files:
    src = f.replace('protocols-en/', 'protocols/').replace('foundations-en/', 'foundations/')
    e = json.load(open(f))
    # an English-only page ("enOnly": true, e.g. foundations-en/01-23) has no Hebrew source: skip the shape and token checks
    h = {} if e.get('enOnly') and not os.path.exists(src) else json.load(open(src))
    errs = []
    if e.get('lang') != 'en-GB': errs.append('lang missing')
    e2 = {k: v for k, v in e.items() if k not in ('lang', 'enOnly')}
    if h and shape(e2) != shape(h): errs.append('shape differs from source')
    hs = dict(strings(h))
    for p, s in strings(e2):
        if re.search('[֐-׿]', s): errs.append(f'Hebrew left at {p}')
        if '!' in s or '...' in s or '…' in s: errs.append(f'! or ellipsis at {p}')
        if re.search(r'\s[–—]\s', s): errs.append(f'dash as punctuation at {p}')
        o = hs.get(p)
        if isinstance(o, str):
            for tok in ('<b>', '{{form:', '[['):
                if s.count(tok) != o.count(tok): errs.append(f'{tok} count differs at {p}')
    # same rule as render.mjs: first word (2+ letters, brackets removed) or the bracketed part must appear in the glossary labels
    gl = ' '.join(x[0] for x in (e.get('glossary') or []) if isinstance(x, list) and x)
    for p, s in strings(e2):
        for t in re.findall(r'\[\[(.+?)\]\]', s):
            key = next((w for w in re.sub(r'\s*\(.*\)\s*', ' ', t).split(' ') if len(w) > 1), None)
            br = re.search(r'\(([^)]+)\)', t)
            if key and key not in gl and not (br and br.group(1) in gl): errs.append(f'[[{t}]] not in glossary')
    if errs: bad += 1; print(f, '\n  ' + '\n  '.join(sorted(set(errs))[:12]))
print(f'{len(files)} files, {bad} with problems')
sys.exit(1 if bad else 0)
