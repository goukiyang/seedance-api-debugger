"""Read-only YouDoo Sound 1.11.61 MCP adapter, executed in the desktop user's session."""
import hashlib
import json
import ntpath
import subprocess
import time
from pathlib import Path


APP = Path(r'D:\YD-1.11.61-07b445b347\YouDooSound-1.11.61-x64\resources\app')


def asset_id(prefix, path):
    normalized = ntpath.normcase(ntpath.normpath(str(path)))
    return hashlib.sha256((prefix + normalized).encode('utf8')).hexdigest()[:32]


def index_asset_ids(root, files):
    # Same identity as the publisher's offline locate_asset.py. Never open its live database.
    prefix = str(root).lower() + '\0'
    ids = {}
    for ident, (relative, _, _) in files.items():
        asset = asset_id(prefix, root / relative)
        ids[asset] = None if asset in ids else ident
    return ids


def _problem(value):
    # 1.11.61 uses the same "open this connection" prompt for a missing
    # session and failed loopback transport. It cannot prove a denial.
    if isinstance(value, dict):
        reasons = [value.get(key) for key in ('code', 'error', 'message')]
    else:
        reasons = [value]
    denied = {'401', '403', 'forbidden', 'unauthorized', 'permission_denied',
              'access denied', 'permission denied', '无权访问', '未授权', '拒绝访问'}
    if any(str(reason).strip().casefold() in denied for reason in reasons):
        return {'error': 'forbidden'}
    return {'error': 'unavailable'}


def _query_once(config, tool, arguments, timeout):
    requests = [
        dict(id=1, method='initialize', params=dict(protocolVersion='2025-06-18', capabilities={},
             clientInfo=dict(name='SD2Sound', version='1.0'))),
        dict(method='notifications/initialized'),
        dict(id=2, method='tools/call', params=dict(name=tool, arguments=arguments)),
    ]
    server = config['mcpServers']['yoodoo_sound']
    lines = ''.join(json.dumps({'jsonrpc': '2.0', **r}) + '\n' for r in requests)
    proc = subprocess.run([server['command'], *server['args']], input=lines.encode(),
                          capture_output=True, timeout=timeout, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    init, response = map(json.loads, proc.stdout.splitlines())
    if not all(isinstance(r, dict) and r.get('jsonrpc') == '2.0' for r in (init, response)):
        raise ValueError('MCP protocol')
    if init.get('id') != 1 or response.get('id') != 2:
        raise ValueError('MCP protocol')
    for reply in (init, response):
        if 'error' in reply:
            return _problem(reply['error'])
        if not isinstance(reply.get('result'), dict):
            raise ValueError('MCP protocol')
    result = response['result']
    page = result.get('structuredContent')
    if result.get('isError', False) is not False:
        if isinstance(page, dict) and 'error' in page:
            return _problem(page['error'])
        return _problem(result['content'][0]['text'])
    if page is None:
        page = json.loads(result['content'][0]['text'])
    if not isinstance(page, dict):
        raise ValueError('MCP payload')
    if 'error' in page:
        return _problem(page['error'])
    if tool == 'yoodoo_list_libraries':
        rows = page.get('libraries')
        if not isinstance(rows, list) or any(
                not isinstance(row, dict) or not isinstance(row.get('library_id'), str)
                or len(row['library_id']) != 24 or any(c not in '0123456789abcdef' for c in row['library_id'])
                for row in rows):
            raise ValueError('MCP libraries')
    return page


def query(config, tool, arguments, timeout=45):
    # Reconnect by launching the configured read-only stdio client anew.
    # Only repeat discovery, never reference encoding or an operation.
    roster = tool == 'yoodoo_list_libraries'
    deadline = time.monotonic() + (min(5.0, timeout) if roster else timeout)
    for delay in ((0, .25, .75) if roster else (0,)):
        if time.monotonic() + delay >= deadline:
            break
        if delay:
            time.sleep(delay)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        try:
            page = _query_once(config, tool, arguments, min(1.5, remaining) if roster else remaining)
        except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError, IndexError):
            page = {'error': 'unavailable'}
        if page.get('error') != 'unavailable':
            return page
    return {'error': 'unavailable'}


def similar(config, job, library, ids):
    if not library or hashlib.sha256(job['library'].encode()).hexdigest()[:24] != library:
        return {'error': 'forbidden'}
    roster = query(config, 'yoodoo_list_libraries', {})
    if 'error' in roster:
        return roster
    if not any(row['library_id'] == library for row in roster['libraries']):
        return {'error': 'forbidden'}
    app = APP
    runtime = app / 'python-runtime' / 'python.exe'
    helper = Path(__file__).with_name('youdoo_reference.py')
    request = dict(library_id=library, library=job['library'], versions=ids, offset=job['offset'], limit=job['limit'])
    if 'pcm' in job:
        request['pcm'] = job['pcm']
    elif 'wav' in job:
        request['wav'] = job['wav']
    else:
        request.update(asset_id=job['asset_id'], source=job['source'])
    if 'start' in job:
        request.update(start=job['start'], end=job['end'])
    proc = subprocess.run([str(runtime), '-B', '-I', str(helper)], cwd=app,
                          input=json.dumps(request).encode(), capture_output=True,
                          timeout=40, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return json.loads(proc.stdout)


def search(config, job, files, ids):
    library = config.get('library_id')
    if not library:
        return {'error': 'forbidden'}
    mode = job['kind']
    if mode == 'similar':
        page = similar(config, job, library, ids)
    else:
        page = query(config, 'yoodoo_search', dict(query=job['q'], mode='ai',
                     library_id=library, offset=job['offset'], limit=job['limit']))
    if 'error' in page:
        return page
    if page['offset'] != job['offset'] or len(page['items']) > job['limit']:
        raise ValueError('MCP page')
    items = []
    for row in page['items']:
        ident = ids.get(row['asset_id'])
        if not ident or row.get('library_id') != library:
            continue
        relative, _, size = files[ident]
        item = dict(id=ident, path=relative, size=size)
        if isinstance(row.get('match_percent'), (float, int)):
            item['match_percent'] = row['match_percent']
        for field in ('score', 'start', 'end', 'duration', 'format', 'sample_rate', 'channels'):
            if field in row:
                item[field] = row[field]
        items.append(item)
    count = len(page['items'])
    offset = page['offset'] + count
    more = bool(page['has_more'] and count and offset <= 1000)
    return dict(items=items, folders=[], engine='YouDoo Sound', mode=mode,
                indexed=page.get('indexed'), offset=page['offset'], nextOffset=offset if more else None, has_more=more,
                fallback=page.get('fallback'), skipped=count - len(items),
                truncated=bool(page.get('truncated') or (page['has_more'] and not more)))
