"""SD2 file-level search with the packaged YouDoo Sound 1.11.61 CPU encoder."""
import base64
import contextlib
import hashlib
import json
from pathlib import Path
import sys


def reference(job):
    if 'pcm' in job:
        raw = base64.b64decode(job['pcm'], validate=True)
        if not 2 <= len(raw) <= 960000 or len(raw) % 2:
            raise ValueError('pcm')
        samples = [np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768]
    else:
        with contextlib.closing(windows(job['source'], job.get('start'), job.get('end'),
                                       strict_range='end' in job)) as frames:
            samples = [audio for _, _, _, audio, _ in frames]
    audible = [s for s in samples if np.isfinite(s).all() and np.any(s)]
    if not audible:
        raise ValueError('silent')
    vectors = reference_encoder.try_encode(audible)
    if vectors is None:
        raise RuntimeError('encoder')
    return vectors


def rank(job):
    # Same maximum cosine score across windows as LibraryService.sound_hits.
    # Use only completed cache pages. No desktop catalog connection or writes.
    vectors = reference(job)
    cache = FileVectorCache(desktop_cache_root(app / 'worldsound.sqlite3'))
    hits = {}
    for page in cache.directory.glob('*.bin'):
        if not page.stem.isdecimal():
            continue
        with page.open('rb') as stream:
            token = stream.read(16)
        record = unpack_page(page, token)
        if record is None:
            continue
        meta, matrix = record
        positions = [i for i, (_, library, _) in enumerate(meta)
                     if hashlib.sha256(library.encode()).hexdigest()[:24] == job['library_id']]
        if not positions:
            continue
        scores = np.max(matrix[positions] @ vectors.T, axis=1)
        for i, score in zip(positions, scores):
            ident, _, ordinal = meta[i]
            if ident != job.get('asset_id') and np.isfinite(score):
                hits[ident] = (float(score), ordinal)
    if not hits:
        raise RuntimeError('cache')
    offset = job['offset']
    end = offset + job['limit']
    order = sorted(hits, key=lambda key: (-hits[key][0], hits[key][1]))
    return dict(offset=offset, indexed=len(hits), has_more=len(order) > end, items=[
        dict(asset_id=key, library_id=job['library_id'], score=hits[key][0])
        for key in order[offset:end]])


if __name__ == '__main__':
    app = Path.cwd()
    sys.path.insert(0, str(app))
    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np
        import reference_encoder
        from region_analysis import windows
        from vector_cache import FileVectorCache, unpack_page, desktop_cache_root
        try:
            response = rank(json.load(sys.stdin.buffer))
        except (OSError, ValueError, RuntimeError) as error:
            response = {'error': str(error) if str(error) in ('silent', 'encoder', 'cache') else 'reference'}
    print(json.dumps(response, allow_nan=False))
