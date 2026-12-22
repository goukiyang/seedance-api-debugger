"""Read the member catalog in short read-only queries. Never use a catalog path for playback."""
import contextlib
import hashlib
import json
import logging
import math
import re
import sqlite3
import subprocess
import time
from functools import lru_cache


@lru_cache(maxsize=1)
def dictionary(app):
    data = json.loads((app / 'ucs_public_8_2_1.json').read_text(encoding='utf-8-sig'))
    return {entry['catid']: entry for entry in data['entries']}


def public_text(value):
    if not isinstance(value, str) or re.search(r'\\|(?:^|\s)/|[A-Za-z]:/|://', value):
        return ''
    return ' '.join(value.split())[:300]


def details(category, data, pixels, ucs):
    entry = ucs.get(data.get('ucsCatId'), {})
    result = dict(category=public_text(category), ucs=public_text(entry.get('cat_zh')),
                  subcategory=public_text(data.get('ucsSubcategory') or entry.get('sub_zh')))
    for value in ((data.get('vendorMetadata') or {}).get('description'),
                  data.get('displayDescription'), data.get('aiDescription')):
        if public_text(value):
            result['description'] = public_text(value)
            break
    for key, source in [('duration', 'duration'), ('sample_rate', 'rate'), ('channels', 'channels')]:
        value = data.get(source)
        if isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
            result[key] = value
    if pixels and len(pixels) <= 256:
        result['thumbnail'] = list(pixels)
    return result


def read_page(adapter, config, root, files, ids, job, search, result=None):
    category = job.get('category')
    try:
        library = config['library_id']
        if hashlib.sha256(str(root).encode()).hexdigest()[:24] != library:
            raise ValueError('scope')
        if job['kind'] == 'search':
            roster = adapter.query(config, 'yoodoo_list_libraries', {}, timeout=3)
            if not any(row['library_id'] == library for row in roster.get('libraries', [])):
                raise ValueError('session')
        app = adapter.APP
        ucs = dictionary(app)
        uri = (app / 'worldsound.sqlite3').as_uri() + '?mode=ro'
        with contextlib.closing(sqlite3.connect(uri, uri=True, timeout=.4)) as db:
            db.execute('PRAGMA query_only=ON')
            if result is None:
                allowed = None
                if category:
                    rows = db.execute("SELECT id,json_extract(data, '$.sourceStamp') FROM asset WHERE library_id=? AND category=?",
                                      (str(root), category))
                    allowed = set()
                    for ident, stamp in rows:
                        key = ids.get(ident)
                        if key in files and hashlib.sha256(f'{files[key][0]}:{stamp}'.encode()).hexdigest()[:32] == key:
                            allowed.add(key)
                result = search(files, job, allowed)
                if category:
                    result['category'] = category
                if not job['offset'] and not job['folder'] and not job['q'] and not category:
                    counts = db.execute('SELECT category,count(*) FROM asset WHERE library_id=? '
                                        'GROUP BY category ORDER BY count(*) DESC', (str(root),))
                    result['categories'] = [dict(name=name, count=count) for name, count in counts
                                            if name and name == public_text(name)]
            prefix = str(root).lower() + '\0'
            targets = {adapter.asset_id(prefix, root / item['path']): item for item in result['items']}
            if not targets:
                return result
            marks = ','.join('?' for _ in targets)
            rows = db.execute(f"""SELECT a.id,a.category,a.data,t.thumbnail FROM asset a
                LEFT JOIN analysis t ON t.asset_id=a.id AND t.stamp=json_extract(a.data,'$.sourceStamp')
                WHERE a.library_id=? AND a.id IN ({marks})""", (str(root), *targets))
            for ident, name, raw, pixels in rows:
                item = targets[ident]
                data = json.loads(raw)
                version = hashlib.sha256(f"{item['path']}:{data.get('sourceStamp')}".encode()).hexdigest()[:32]
                if ids.get(ident) == version == item['id']:
                    item.update(details(name, data, pixels, ucs))
            if 'categories' in result:
                # The keyword worker has an eight-second budget. Skip slow progress counts.
                deadline = time.monotonic() + 1.5
                db.set_progress_handler(lambda: int(time.monotonic() > deadline), 5000)
                ready, total = db.execute("""
                    SELECT count(v.asset_id),count(*) FROM asset a
                    LEFT JOIN file_vector v ON v.asset_id=a.id AND v.model=?
                      AND length(v.vector)=2048 AND v.stamp=json_extract(a.data,'$.sourceStamp')
                    WHERE a.library_id=?
                """, ('laion-clap-htsat-fused/file-v1', str(root))).fetchone()
                db.set_progress_handler(None, 0)
                result['coverage'] = dict(ready=ready, total=total)
            return result
    except (sqlite3.Error, OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError) as exc:
        logging.warning('Catalog metadata unavailable: %s', type(exc).__name__)
        if category and result is None:
            raise ValueError('catalog unavailable') from exc
        return result if result is not None else search(files, job)
