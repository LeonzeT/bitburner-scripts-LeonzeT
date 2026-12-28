"""Generate the deployment index from the checkout, independent of the working directory."""
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent
excluded = {'.git', 'Temp', 'deploy', 'tests', 'backup', 'backup 2', 'node_modules', 'tools'}
files = {}
for path in sorted(root.rglob('*')):
    name = path.relative_to(root)
    if excluded.intersection(name.parts) or not path.is_file():
        continue
    if path.name == 'package.js':
        continue
    if path.suffix not in {'.js', '.script'} and path.name != 'script-paths.json':
        continue
    files[name.as_posix()] = hashlib.sha256(path.read_text(encoding='utf-8-sig').encode('utf-8')).hexdigest()

registry = json.loads((root / 'script-paths.json').read_text(encoding='utf-8-sig'))
required = {v.lstrip('/') for k, v in registry.items() if not k.startswith('_')}
required.update('Remote/' + s + '.js' for s in ('grow-target', 'hack-target', 'manualhack-target', 'share', 'weak-target'))
if missing := required - files.keys():
    raise SystemExit(f'Missing runtime files: {sorted(missing)}')
(root / 'manifest.json').write_bytes((json.dumps(files, indent=2) + '\n').encode())
print(f'Indexed {len(files)} files')
