"""Read-only sound worker for the signed-in Windows user. No incoming port."""
import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import json
import logging
import os
from pathlib import Path
import stat
import subprocess
import threading
import time
import urllib.request

import imageio_ffmpeg

ROOT = Path(r'\\172.28.252.43\游戏音效\音效库')
HOME = Path(__file__).resolve().parent
# The scheduled task uses Python -I, so load the verified sibling explicitly.
adapter_spec = spec_from_file_location("youdoo_ai", HOME / "youdoo_ai.py")
if adapter_spec is None or adapter_spec.loader is None:
    raise ImportError("Cannot load the installed YouDoo Sound adapter")
youdoo_ai = module_from_spec(adapter_spec)
adapter_spec.loader.exec_module(youdoo_ai)
catalog_spec = spec_from_file_location('youdoo_catalog', HOME / 'youdoo_catalog.py')
metadata = module_from_spec(catalog_spec)
catalog_spec.loader.exec_module(metadata)
ENDPOINT = 'https://sd2.youdooart.com/api/tools/sounds/worker'
FORMATS = {'.wav', '.mp3', '.ogg', '.flac', '.aif', '.aiff', '.m4a', '.wma', '.au', '.opus', '.aac'}
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def index_library():
    files = {}
    pending = [ROOT]
    while pending:
        directory = pending.pop()
        with os.scandir(directory) as entries:
            for entry in entries:
                info = entry.stat(follow_symlinks=False)
                if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    continue
                path = Path(entry.path)
                if entry.is_dir(follow_symlinks=False):
                    pending.append(path)
                elif path.suffix.lower() in FORMATS and entry.is_file(follow_symlinks=False):
                    relative = path.relative_to(ROOT).as_posix()
                    identity = f'{relative}:{info.st_size}:{info.st_mtime_ns}'
                    ident = hashlib.sha256(identity.encode()).hexdigest()[:32]
                    files[ident] = (relative, relative.casefold(), info.st_size)
    if not files:
        raise RuntimeError('empty share')
    logging.info('Indexed %d sounds', len(files))
    return dict(sorted(files.items(), key=lambda entry: entry[1][1]))


def search(files, job, allowed=None):
    words = job['q'].casefold().split()
    folder = job['folder']
    prefix = folder + '/' if folder else ''
    start = job['offset']
    total = 0
    items = []
    folders = {}
    for ident, (relative, text, size) in files.items():
        if allowed is not None and ident not in allowed:
            continue
        if prefix and not relative.startswith(prefix):
            continue
        if words and not all(word in text for word in words):
            continue
        rest = relative[len(prefix):]
        if '/' in rest:
            child = rest.split('/', 1)[0]
            folders[child] = folders.get(child, 0) + 1
        if start <= total < start + job['limit']:
            items.append(dict(id=ident, path=relative, size=size))
        total += 1
    return dict(total=total, items=items, folders=[dict(name=k, count=v) for k, v in folders.items()])


def source_path(files, ident):
    relative, _, _ = files[ident]
    path = (ROOT / relative).resolve(strict=True)
    if not path.is_relative_to(ROOT.resolve(strict=True)):
        raise KeyError(ident)
    info = path.stat()
    version = f'{relative}:{info.st_size}:{info.st_mtime_ns}'
    if hashlib.sha256(version.encode()).hexdigest()[:32] != ident:
        raise KeyError(ident)
    return path


def preview(files, ident, start=0):
    path = source_path(files, ident)
    result = subprocess.run([
        FFMPEG, '-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
        '-ss', str(start), '-i', str(path), '-vn', '-t', '30', '-ac', '2', '-ar', '44100',
        '-codec:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', 'pipe:1',
    ], capture_output=True, timeout=12, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return result.stdout


def exchange(data, **headers):
    request = urllib.request.Request(ENDPOINT, data=data, headers={
        'Authorization': 'Bearer ' + token, 'Content-Type': 'application/octet-stream', **headers,
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def serve(ai=False):
    while True:
        try:
            raw = exchange(b'', **({'X-Sound-Lane': 'youdoo'} if ai else {}))
            if not raw:
                continue
            job = json.loads(raw)
            try:
                files, ids = catalog
                if job['kind'] in ('ai', 'similar'):
                    if job['kind'] == 'similar' and 'id' in job:
                        job['source'] = str(source_path(files, job['id']))
                        asset = youdoo_ai.asset_id(str(ROOT).lower() + '\0', ROOT / files[job['id']][0])
                        if ids.get(asset) != job['id']:
                            raise KeyError('ambiguous asset')
                        job['asset_id'] = asset
                    config = json.loads((HOME / 'youdoo.json').read_text(encoding='utf-8-sig'))
                    if job['kind'] == 'similar':
                        job['library'] = str(ROOT)
                    result = youdoo_ai.search(config, job, files, ids)
                    if job['kind'] == 'similar' and 'id' in job:
                        source_path(files, job['id'])
                    if result.get("items"):
                        metadata.read_page(youdoo_ai, config, ROOT, files, ids, job, search, result)
                    data = json.dumps(result, ensure_ascii=False, allow_nan=False).encode()
                elif job['kind'] == 'preview':
                    data = preview(files, job['id'], job.get('start', 0))
                elif job['kind'] == 'original':
                    with source_path(files, job['id']).open('rb') as stream:
                        stream.seek(job['offset'])
                        data = stream.read(512 * 1024)
                    source_path(files, job['id'])
                else:
                    try:
                        config = json.loads((HOME / 'youdoo.json').read_text(encoding='utf-8-sig'))
                    except (OSError, ValueError):
                        config = {}
                    result = metadata.read_page(youdoo_ai, config, ROOT, files, ids, job, search)
                    data = json.dumps(result, ensure_ascii=False).encode()
                status = 'ok'
            except (KeyError, OSError, ValueError, TypeError, subprocess.SubprocessError) as error:
                logging.warning('Cannot serve %s: %s', job['kind'], type(error).__name__)
                data, status = b'', 'unavailable'
            exchange(data, **{'X-Sound-Job': job['job'], 'X-Sound-Result': status})
        except (OSError, ValueError) as error:
            logging.warning('Worker connection: %s', type(error).__name__)
            time.sleep(5)


if __name__ == '__main__':
    logging.basicConfig(filename=HOME / 'worker.log', format='%(asctime)s %(message)s', level=logging.INFO)
    token = (HOME / 'worker.key').read_text(encoding='utf-8-sig').strip()
    catalog = None
    while True:
        try:
            updated = index_library()
        except (OSError, RuntimeError) as error:
            logging.warning('Cannot refresh: %s', type(error).__name__)
            time.sleep(60)
            continue
        initial = not catalog
        catalog = updated, youdoo_ai.index_asset_ids(ROOT, updated)
        if initial:
            threading.Thread(target=serve, args=(True,), daemon=True).start()
            for _ in range(3):
                threading.Thread(target=serve, daemon=True).start()
        time.sleep(1800)
