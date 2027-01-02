#!/usr/bin/env python3
# get-sounds.py: every sound strudel.cc uses, into sounds/ (not in git). Run it again to go on where it stopped.
#   python3 scripts/get-sounds.py [set ...]      sets: piano vcsl tidal-drum-machines uzu-drumkit uzu-wavetables mridangam dirt soundfonts
# VCSL is 2.6 GB of wav: each file becomes an mp3 as it arrives (ffmpeg) and the wav is dropped. The rest is kept as it is.
# Writes sounds/<set>.json (Strudel's own list, pointing here), sounds/SOURCES.md, and stops when the disk has under 4 GB left.
import concurrent.futures as cf, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.parse, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'sounds')
RAW, CDN = 'https://raw.githubusercontent.com/', 'https://strudel.b-cdn.net/'
SETS = {  # name: (folder, where the files are, license as far as we found it)
  'piano': ('piano', RAW + 'felixroos/dough-samples/main/piano/', 'Salamander Grand Piano V3, Alexander Holm, CC BY 3.0: credit needed'),
  'uzu-drumkit': ('uzu-drumkit', RAW + 'tidalcycles/uzu-drumkit/main/', 'Unlicense (public domain)'),
  'uzu-wavetables': ('uzu-wavetables', RAW + 'tidalcycles/uzu-wavetables/main/', 'none stated for the whole set'),
  'mridangam': ('mrid', RAW + 'yaxu/mrid/main/', 'CC BY-SA 4.0, Arthur Carabott 2022, performer Harishankar V Menon: credit needed'),
  'dirt': ('Dirt-Samples', RAW + 'tidalcycles/Dirt-Samples/master/', 'none stated'),
  'soundfonts': ('soundfonts', RAW + 'felixroos/webaudiofontdata/master/sound/', 'collection MIT; the fonts in it are by other makers'),
  'tidal-drum-machines': ('tidal-drum-machines/machines', RAW + 'ritchse/tidal-drum-machines/main/machines/', 'none stated'),
  'vcsl': ('VCSL', RAW + 'sgossner/VCSL/master/', 'Versilian Community Sample Library, CC0'),
}
MORE = {  # made by scripts/get-orchestra.mjs
  'orchestra': ('https://github.com/sgossner/VSCO-2-CE', 'VSCO 2 Community Edition, Versilian Studios, CC0'),
  'musyng': ('https://github.com/gleitz/midi-js-soundfonts', 'Musyng Kite soundfont, CC BY-SA 3.0: credit needed, and the changed notes under the same license'),
}
def get(url, tries=4):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'local-copy'}), timeout=60).read()
        except Exception as e:
            if i == tries - 1 or getattr(e, 'code', 0) == 404: raise
            time.sleep(2 ** i * 2)
def walk(o, fn):
    if isinstance(o, str): return fn(o)
    if isinstance(o, list): return [walk(x, fn) for x in o]
    return {k: walk(v, fn) for k, v in o.items() if k != '_base'}
def names_of(name):
    if name == 'dirt':
        src = get('https://codeberg.org/uzu/strudel/raw/branch/main/website/src/repl/prebake.mjs').decode(); m = {}
        for f in re.findall(r"'([\w-]+/[^']+\.wav)'", src): m.setdefault(f.split('/')[0], []).append(f)
        return m
    if name == 'soundfonts':
        gm = open(os.path.join(ROOT, '../strudel-app/node_modules/@strudel/soundfonts/gm.mjs')).read()
        return {'fonts': sorted({n + '.js' for n in re.findall(r"'(\d{4}_\w+)'", re.sub(r'(?m)^\s*//.*$', '', gm))})}
    return json.loads(get(CDN + name + '.json'))
def one(url, dest, mp3):
    if os.path.exists(dest): return 0
    if shutil.disk_usage(ROOT).free < 4e9: raise SystemExit('Under 4 GB free: stopped.')
    data = get(url); os.makedirs(os.path.dirname(dest), exist_ok=True); part = dest + '.part'
    if mp3:
        with tempfile.NamedTemporaryFile(suffix='.wav') as t:
            t.write(data); t.flush()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t.name, '-map', '0:a', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', part], check=True)
    else: open(part, 'wb').write(data)
    os.replace(part, dest); return len(data)
def main(only):
    failed = {}
    for name in only or SETS:
        folder, base, _ = SETS[name]; m = names_of(name); jobs = {}; mp3 = name == 'vcsl'
        def local(f):
            p = urllib.parse.unquote(f).lstrip('/')
            if '..' in p.split('/'): raise ValueError(p)
            out = re.sub(r'\.wav$', '.mp3', p, flags=re.I) if mp3 else p
            jobs[out] = base + urllib.parse.quote(p); return urllib.parse.quote(out)
        listing = walk(m, local); done = 0; bad = []
        with cf.ThreadPoolExecutor(10) as ex:
            fs = {ex.submit(one, u, os.path.join(ROOT, folder, p), mp3): p for p, u in jobs.items()}
            for f in cf.as_completed(fs):
                try: f.result(); done += 1
                except SystemExit: ex.shutdown(cancel_futures=True); raise
                except Exception as e: bad.append((fs[f], str(e)[:80]))
                if done % 200 == 0: print(name, done, '/', len(jobs), flush=True)
        gone = {urllib.parse.quote(p) for p, _ in bad}
        def keep(o):  # a file that could not be had is left out of the list
            if isinstance(o, str): return None if o in gone else o
            if isinstance(o, list): return [x for x in map(keep, o) if x]
            return {k: v for k, v in ((k, keep(v)) for k, v in o.items()) if v}
        if name != 'soundfonts': json.dump(keep(listing), open(os.path.join(ROOT, name + '.json'), 'w'))
        print('DONE', name, done, 'of', len(jobs), 'missing', bad[:3], len(bad), flush=True)
    with open(os.path.join(ROOT, 'SOURCES.md'), 'w') as f:
        f.write('# Where these sounds come from\n\nA local copy, not published. "None stated" means: ask before hosting it.\n\n| Set | From | License |\n|---|---|---|\n' + ''.join(f'| {n} | {b} | {l} |\n' for n, (_, b, l) in SETS.items()) + ''.join(f'| {n} | {b} | {l} |\n' for n, (b, l) in MORE.items()))
os.makedirs(ROOT, exist_ok=True); main(sys.argv[1:])
