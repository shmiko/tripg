"""Build a precompiled cPanel distribution and a separate source ZIP."""
import hashlib
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'release'
out.mkdir(parents=True, exist_ok=True)
package = json.loads((root / 'package.json').read_text())
base = 'calmapit-' + package['version']
server_files = ['app.js', 'auth.js', 'db.js', 'server.js', 'staging.js', 'mysql.js', 'storage.js',
                'mail.js', 'recovery.js', 'errors.js',
                'scripts/import-sqlite.js', 'passenger.js', 'deploy.sh', 'DEPLOY.md',
                'scripts/preflight.js', 'scripts/backup.js', 'CPANEL.md',
                'MAP-DATA.md', 'THIRD-PARTY.txt']
source_files = ['index.html', 'classic.html', 'package.json', 'package-lock.json', 'README.md',
                'tsconfig.json', 'vite.config.mjs', '.gitignore', 'scripts/package.py',
                'tools/walking/build.py', 'qa/accounts.py', 'qa/explore.py', 'qa/planner.py',
                'qa/deploy.sh', 'qa/mysql.test.js', 'qa/import-sqlite.test.js']
def matches(*patterns):
    return sorted({p.relative_to(root).as_posix() for pattern in patterns for p in root.glob(pattern)
                   if p.is_file() and not p.is_symlink() and not p.name.startswith('.')})

dist = ['dist/index.html', 'dist/classic.html'] + matches('dist/assets/*.js', 'dist/assets/*.css', 'dist/assets/*.woff*',
                                    'dist/assets/walking-graph-*.json', 'dist/images/*.svg', 'dist/images/*.png',
                                    'dist/images/poster/*.webp')
source_files += matches('src/*.ts', 'src/*.tsx', 'src/*.css', 'src/*.json',
                        'src/concept/*', 'tools/map/*', 'public/images/poster/*.webp',
                        'test/*.test.js', 'test/*.test.mjs', 'public/images/*.png', 'public/images/*.svg')
if not any(p.startswith('dist/assets/walking-graph-') for p in dist):
    sys.exit('Run npm run build before packaging.')
runtime = {k: package[k] for k in ('name', 'version', 'private', 'description', 'main', 'type', 'engines')}
runtime['scripts'] = {k: package['scripts'][k] for k in ('start', 'preflight', 'backup')}
runtime['calmapitDefaultDriver'] = 'mysql'
runtime['dependencies'] = {k: package['dependencies'][k] for k in ('mysql2', 'nodemailer')}
# Include the exact server dependency tree and integrity values, without
# shipping the Vite development toolchain or platform-specific node_modules.
lock = json.loads((root / 'package-lock.json').read_text())
packages = lock['packages']
runtime_packages = {'': {k: runtime[k] for k in ('name', 'version', 'engines', 'dependencies')}}
def include_deps(parent):
    for name in sorted(set(runtime_packages[parent].get('dependencies', {})) | set(runtime_packages[parent].get('peerDependencies', {}))):
        nested = parent + '/node_modules/' + name
        key = nested if nested in packages else 'node_modules/' + name
        if key not in runtime_packages:
            runtime_packages[key] = packages[key]
            include_deps(key)
include_deps('')
lock['packages'] = runtime_packages
for cpanel in (True, False):
    target = out / (base + ('-cpanel' if cpanel else '') + '.zip')
    with ZipFile(target, 'w', ZIP_DEFLATED, compresslevel=9) as archive:
        for name in sorted(server_files + dist + ([] if cpanel else source_files)):
            if (root / name).resolve() != root / name:
                raise ValueError('Unexpected symbolic link ' + name)
            archive.write(root / name, name)
        if cpanel:
            archive.writestr('package.json', json.dumps(runtime, indent=2) + '\n')
            archive.writestr('package-lock.json', json.dumps(lock, indent=2) + '\n')
            manifest = {p: hashlib.sha256((root / p).read_bytes()).hexdigest() for p in dist}
            archive.writestr('build-files.json', json.dumps(manifest, indent=2) + '\n')
    print(target, target.stat().st_size, 'bytes')
