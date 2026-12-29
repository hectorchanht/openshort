#!/usr/bin/env python3
"""Mutation check: break product code on purpose and confirm `node test.js` goes red.

Usage: python3 tools/mutation-check.py
Each mutation runs in its own temp copy, so the working tree is never edited.
Add a (file, old, new) row for each new behaviour you test; `old` must occur exactly once.
Exit 1 if a mutation survives, no longer applies, or the unbroken suite is already red.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME, FEED = 'scripts/dawn-chrome.mjs', 'feed/index.html'
GATE, ROUTES, CORE = 'functions/_middleware.js', '_routes.json', 'shorts.js'
MUTATIONS = [
    (CHROME, "if (cmd === 'check' && r.status === 0 && ", "if (false && "),
    (CHROME, "process.exit(r.status ?? 1)", "process.exit(r.status ?? 0)"),
    (CHROME, "fs.rmSync(dir", "0&&fs.rmSync(dir"),
    (CHROME, "|| 'check'", "|| 'sync'"),
    (FEED, "sc.onerror=function(){rulesP=null;", "sc.onerror=function(){"),
    (FEED, "e.preventDefault(); if(h===HALL)return;", "e.preventDefault();"),
    (FEED, "params=new URLSearchParams(location.search);\n      drawTabs", "drawTabs"),
    (FEED, "e.ctrlKey||e.shiftKey||", ""),
    (FEED, "else { feed.innerHTML='';", "else {"),
    (GATE, "if (isPublic(url.pathname) ||", "if (true ||"),
    (GATE, "path === r));", "path.startsWith(r)));"),
    (GATE, "new URL('/404', url)", "url"),
    (GATE, "status: 404", "status: page.status"),
    (GATE, "request.method === 'HEAD' ? null : page.body", "page.body"),
    (GATE, "|| hit(config.functions, url.pathname)", ""),
    (GATE, ".replace(/\\/index$/, '/')", ""),
    (ROUTES, '    "/buttons.css",\n', ""),
    (ROUTES, '"/feed/*"', '"/feed/*", "/t*"'),
    (FEED, "--ease:", "--eaze:"),
    (CORE, "openpaper: 180, openinsurance: 180", "openpaper: 180"),
    (FEED, "'openinsurance','opent1'];", "'openinsurance'];"),
]


def run(m):
    """m = one mutation, or None for the unbroken baseline. Returns (good, message)."""
    with tempfile.TemporaryDirectory(prefix='openshort-mut-') as tmp:
        repo = os.path.join(tmp, 'repo')
        shutil.copytree(ROOT, repo, ignore=shutil.ignore_patterns('.git', '.claude', 'node_modules'))
        if m:
            path = os.path.join(repo, m[0])
            with open(path, encoding='utf-8') as f:
                src = f.read()
            if src.count(m[1]) != 1:
                return False, 'STALE     %s: %r occurs %d times' % (m[0], m[1][:50], src.count(m[1]))
            with open(path, 'w', encoding='utf-8') as f:
                f.write(src.replace(m[1], m[2]))
        r = subprocess.run(['node', 'test.js'], cwd=repo, capture_output=True, text=True, timeout=60)
    if not m:
        return r.returncode == 0, 'BASELINE  exit %d' % r.returncode
    fails = [line for line in r.stderr.splitlines() if line.startswith('FAIL')]
    good = r.returncode != 0 and bool(fails)
    return good, '%s %s: %r %s' % ('CAUGHT   ' if good else 'SURVIVED ', m[0], m[1][:50], fails[0] if fails else '')


with ThreadPoolExecutor(4) as pool:
    results = list(pool.map(run, [None] + MUTATIONS))
for _, msg in results:
    print(msg)
sys.exit(0 if all(good for good, _ in results) else 1)
