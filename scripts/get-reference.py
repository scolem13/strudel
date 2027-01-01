#!/usr/bin/env python3
"""Strudel's own reference (third-party/strudel/doc.json, made by its jsdoc-json; AGPL like this app) made small for the Explore panel.
python3 -I scripts/get-reference.py   writes strudel-app/src/reference.json: [{n name, d words, k kind, t type, c code to put in, a other names, x examples, p what goes in the brackets [[name, words]]}]"""
import html, json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOT = {'internals', 'external_io', 'midi', 'osc', 'motion', 'superdirt', 'visualization', 'draw', 'csound', 'dough', 'webaudio', 'codemirror'}
# newer than the Strudel this app is built with, or silent by nature: found by the app test's part examples
SKIP = {'gap', 'silence', 'nothing', 'degradeByWith', 'stepearly', 'steplate', 'fairShare', 'getFrequency', 'ftranspose'}
KIND = [('filter', 'effect', 'Filter'), ('fm', 'effect', 'Synthesis'), ('wavetable', 'effect', 'Synthesis'), ('distortion', 'effect', 'Distortion'), ('samples', 'effect', 'Samples'), ('envelope', 'effect', 'Envelope'), ('lfo', 'effect', 'Movement'),
        ('orbit', 'effect', 'Space'), ('amplitude', 'effect', 'Loudness'), ('xen', 'harmony', 'Tuning'), ('tonal', 'harmony', 'Scales and chords'), ('pitch', 'effect', 'Pitch'), ('superdough', 'effect', 'More effects'), ('random', 'change', 'Chance'), ('stepwise', 'structure', 'Steps'),
        ('combiners', 'structure', 'Joining patterns'), ('generators', 'change', 'Moving numbers'), ('math', 'change', 'Numbers'), ('temporal', 'change', 'Time'), ('functional', 'change', 'Time')]
def call(text, name):  # .name( ... ) with its brackets closed, out of an example
    m = re.search(r'\.' + re.escape(name) + r'\(', text)
    if not m: return None
    depth, quote = 0, ''
    for i in range(m.end() - 1, len(text)):
        c = text[i]
        if quote: quote = '' if c == quote else quote
        elif c in '"\'`': quote = c
        elif c in '([{': depth += 1
        elif c in ')]}':
            depth -= 1
            if not depth: return text[m.start():i + 1]
out, seen = [], set()
for x in json.load(open(os.path.join(ROOT, 'third-party/strudel/doc.json')))['docs']:
    n, tags = x.get('name'), [t for t in x.get('tags') or [] if isinstance(t, str)]
    if not n or n in seen or n in SKIP or not x.get('examples') or not tags or NOT & set(tags) or any('noauto' in str(t).lower() for t in x.get('tags')): continue
    kind = next((k for k in KIND if k[0] in tags), None); ex = [e.strip() for e in x['examples'] if not re.search(r'samples\(|https?:|\._?(pianoroll|scope|punchcard|spiral|pitchwheel|fscope|spectrum|log|print)|slider\(|setDefault|mousex|mousey|setMax|setGain|useRNG|\.osc\(|\.xen\(|\.tune\(|edoScale|withBase|morgana', e)]
    if not kind or not ex: continue
    seen.add(n); d = html.unescape(re.sub(r'<[^>]+>', '', x.get('description') or '')); d = re.sub(r'\s+', ' ', d).strip()
    code = next((c for c in (call(e, n) for e in ex) if c and '\n' not in c), None)
    if len(d) > 300: d = d[:300].rsplit('. ', 1)[0].rstrip('.') + '.' if '. ' in d[:300] else d[:300].rsplit(' ', 1)[0] + '…'  # whole sentences
    words = lambda t: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', t or ''))).strip()
    p = [[q['name'], words(q.get('description'))[:160]] for q in x.get('params') or [] if q.get('name') and '.' not in q['name'] and q['name'] != 'pat']
    out.append({'n': n, 'd': d, 'k': kind[1], 't': kind[2], 'c': code, 'a': x.get('synonyms_text') or '', 'x': ex[:3], **({'p': p} if p else {})})
json.dump(out, open(os.path.join(ROOT, 'strudel-app/src/reference.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'entries', os.path.getsize(os.path.join(ROOT, 'strudel-app/src/reference.json')) // 1024, 'KB')
