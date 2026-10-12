#!/usr/bin/env python3
"""
Replace `fontSize: N` (+ adjacent matching `fontWeight`) with the equivalent theme typography token,
only when (size, weight) is an exact token match. Usage: apply-typography-tokens.py file...
Skips files that don't already import `typography`. Prints replaced counts.
"""
import re, sys
TOK = {  # (size, weight) -> token ; weight None = regular (400 / unset)
    (40,"800"):"displayLg",(32,"800"):"displayMd",(28,"800"):"displaySm",(24,"700"):"titleLg",
    (20,"700"):"titleMd",(17,"700"):"titleSm",(15,"600"):"subtitle",(16,"400"):"bodyLg",
    (14,"400"):"bodyMd",(13,"400"):"bodySm",(13,"600"):"label",(11,"700"):"overline",
    (12,"400"):"caption",(15,"700"):"button",
    (16,"600"):"bodyLgStrong",(14,"700"):"bodyMdStrong",(13,"700"):"labelStrong",
    (12,"600"):"captionStrong",(11,"600"):"micro",
}
pair_a = re.compile(r'^(\s*)fontSize: (\d+),\n\s*fontWeight: "(\d+)",\n', re.M)
pair_b = re.compile(r'^(\s*)fontWeight: "(\d+)",\n\s*fontSize: (\d+),\n', re.M)
inline_a = re.compile(r'fontSize: (\d+), fontWeight: "(\d+)"')
inline_b = re.compile(r'fontWeight: "(\d+)", fontSize: (\d+)')
solo   = re.compile(r'^(\s*)fontSize: (\d+),\n', re.M)

def run(path):
    s = open(path).read()
    if not re.search(r'\btypography\b[^;\n]*from|import \{[^}]*\btypography\b', s):
        print(f"skip (no typography import): {path}"); return
    n = 0
    def a(m):
        nonlocal n
        t = TOK.get((int(m.group(2)), m.group(3)))
        if not t: return m.group(0)
        n += 1; return f"{m.group(1)}...typography.{t},\n"
    def b(m):
        nonlocal n
        t = TOK.get((int(m.group(3)), m.group(2)))
        if not t: return m.group(0)
        n += 1; return f"{m.group(1)}...typography.{t},\n"
    def ia(m):
        nonlocal n
        t = TOK.get((int(m.group(1)), m.group(2)))
        if not t: return m.group(0)
        n += 1; return f"...typography.{t}"
    def ib(m):
        nonlocal n
        t = TOK.get((int(m.group(2)), m.group(1)))
        if not t: return m.group(0)
        n += 1; return f"...typography.{t}"
    s = pair_a.sub(a, s); s = pair_b.sub(b, s)
    s = inline_a.sub(ia, s); s = inline_b.sub(ib, s)
    open(path, "w").write(s)
    print(f"{n:3d} replaced  {path}")
for p in sys.argv[1:]: run(p)
