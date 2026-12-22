"""SD2 file-level search with the packaged YouDoo Sound 1.11.61 CPU encoder."""
import base64
import contextlib
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile


def reference(job):
    if 'pcm' in job:
        raw = base64.b64decode(job['pcm'], validate=True)
        if not 2 <= len(raw) <= 960000 or len(raw) % 2:
            raise ValueError('pcm')
        samples = [np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768]
    else:
        with contextlib.ExitStack() as stack:
            if 'wav' in job:
                folder = stack.enter_context(tempfile.TemporaryDirectory(prefix='sd2-reference-'))
                source = Path(folder) / 'reference.wav'
                source.write_bytes(base64.b64decode(job['wav'], validate=True))
            else:
                source = job['source']
            frames = stack.enter_context(contextlib.closing(windows(
                str(source), job.get('start'), job.get('end'), strict_range='end' in job)))
            samples = [audio for _, _, _, audio, _ in frames]
    audible = [s for s in samples if np.isfinite(s).all() and np.any(s)]
    if not audible:
        raise ValueError('silent')
    vectors = reference_encoder.try_encode(audible)
    if vectors is None:
        raise RuntimeError('encoder')
    return vectors


def snapshot(catalog, cache, library):
    # Read page versions and authoritative fallback rows in one read transaction.
    # No immutable=1: the catalog may have a live WAL.
    with contextlib.closing(sqlite3.connect(catalog.resolve().as_uri() + '?mode=ro',
                                            uri=True, timeout=2)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        tokens = dict(db.execute('SELECT page,token FROM file_vector_pages_v1'))
        rows = db.execute("""
            SELECT v.rowid >> 8, a.id, a.ordinal, v.stamp, a.path
              FROM asset a JOIN file_vector v ON a.id=v.asset_id
             WHERE a.library_id=? AND v.model=? AND length(v.vector)=2048
               AND json_extract(a.data,'$.sourceStamp')=v.stamp
        """, (library, FILE_MODEL)).fetchall()
        pages = {}
        for number, ident, ordinal, stamp, path in rows:
            pages.setdefault(number, []).append((ident, ordinal, stamp, path))
        records = {}
        for number, entries in pages.items():
            page = None
            if number in tokens:
                try:
                    page = unpack_page(cache / f'{number}.bin', tokens[number])
                except (OSError, ValueError):
                    pass
            vectors = {}
            if page is not None:
                meta, matrix = page
                vectors = {ident: vector for (ident, scope, _), vector in zip(meta, matrix)
                           if scope == library}
            if any(ident not in vectors for ident, *_ in entries):
                blobs = db.execute("""
                    SELECT v.asset_id,v.vector FROM file_vector v JOIN asset a ON a.id=v.asset_id
                     WHERE v.rowid BETWEEN ? AND ? AND v.model=? AND length(v.vector)=2048
                       AND a.library_id=?
                """, (number << 8, (number << 8) + 255, FILE_MODEL, library)).fetchall()
                vectors = {ident: np.frombuffer(blob, dtype='<f4') for ident, blob in blobs}
            for ident, ordinal, stamp, path in entries:
                vector = vectors.get(ident)
                if vector is not None:
                    records[ident] = (ordinal, stamp, path, vector)
    return records


def rank(job):
    vectors = reference(job)
    catalog = app / 'worldsound.sqlite3'
    cache = FileVectorCache(desktop_cache_root(catalog))
    library = job['library']
    if hashlib.sha256(library.encode()).hexdigest()[:24] != job['library_id']:
        raise ValueError('scope')
    records = snapshot(catalog, cache.directory, library)
    # Intersect with the same network scan used for preview and download.
    # A path may have been replaced while its original vector is still indexed.
    root = Path(library)
    valid = []
    for ident, (ordinal, stamp, path, vector) in records.items():
        try:
            relative = Path(path).relative_to(root)
        except ValueError:
            continue
        if '..' in relative.parts:
            continue
        version = hashlib.sha256(f'{relative.as_posix()}:{stamp}'.encode()).hexdigest()[:32]
        if job['versions'].get(ident) == version and np.isfinite(vector).all() and np.any(vector):
            valid.append((ordinal, ident, vector))
    valid.sort(key=lambda entry: entry[0])
    count = len(valid)
    if not count:
        raise RuntimeError('cache')
    if 'asset_id' in job:
        valid = [row for row in valid if row[1] != job['asset_id']]
    # Use the same per-window float32 matrix multiplication as LibraryService.sound_hits.
    matrix = np.asarray([row[2] for row in valid], dtype=np.float32).reshape(-1, 512)
    scores = np.full(len(valid), -np.inf, dtype=np.float32)
    for vector in vectors:
        np.maximum(scores, matrix @ vector, out=scores)
    order = np.argsort(-scores, kind='stable')
    offset = job['offset']
    end = offset + job['limit']
    return dict(offset=offset, indexed=count, has_more=len(order) > end, items=[
        dict(asset_id=valid[i][1], library_id=job['library_id'], score=float(scores[i]))
        for i in order[offset:end]])


if __name__ == '__main__':
    app = Path.cwd()
    sys.path.insert(0, str(app))
    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np
        import reference_encoder
        from region_analysis import windows
        from library_store import FILE_MODEL
        from vector_cache import FileVectorCache, unpack_page, desktop_cache_root
        try:
            response = rank(json.load(sys.stdin.buffer))
        except (OSError, ValueError, RuntimeError, sqlite3.Error) as error:
            response = {'error': str(error) if str(error) in ('silent', 'encoder', 'cache') else 'reference'}
    print(json.dumps(response, allow_nan=False))
