from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
a='const unsupported=["gang-handoff-pilot","idle-crime-pilot","corp-growth-pilot","corp-q-focused","infiltration-mode"];\nconst reduced=supplied.filter(([k])=>!unsupported.includes(String(k)));'
b='const unsupported=["gang-handoff-pilot","idle-crime-pilot","corp-growth-pilot","corp-q-focused"];\nconst reduced=supplied.filter(([k])=>!unsupported.includes(String(k))&&k!=="infiltration-mode");'
assert s.count(a)==1
p.write_text(s.replace(a,b))
