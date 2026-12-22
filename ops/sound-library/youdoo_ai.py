"""Read-only YouDoo Sound 1.11.61 MCP adapter, executed in the desktop user's session."""
import hashlib
import json
import ntpath
import subprocess


def index_asset_ids(root, files):
    # Same identity as the publisher's offline locate_asset.py. Never open its live database.
    prefix = str(root).lower() + '\0'
    ids = {}
    for ident, (relative, _, _) in files.items():
        path = ntpath.normcase(ntpath.normpath(str(root / relative)))
        asset = hashlib.sha256((prefix + path).encode('utf8')).hexdigest()[:32]
        ids[asset] = None if asset in ids else ident
    return ids


def search(config, job, files, ids):
    library = config['library_id']
    requests = [
        dict(id=1, method='initialize', params=dict(protocolVersion='2025-06-18', capabilities={},
             clientInfo=dict(name='SD2Sound', version='1.0'))),
        dict(method='notifications/initialized'),
        dict(id=2, method='tools/call', params=dict(name='yoodoo_search', arguments=dict(
            query=job['q'], mode='ai', library_id=library, offset=job['offset'], limit=job['limit']))),
    ]
    server = config['mcpServers']['yoodoo_sound']
    lines = ''.join(json.dumps({'jsonrpc': '2.0', **r}) + '\n' for r in requests)
    proc = subprocess.run([server['command'], *server['args']], input=lines.encode(),
                          capture_output=True, timeout=45, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    init, response = map(json.loads, proc.stdout.splitlines())
    if init.get('id') != 1 or response.get('id') != 2 or 'result' not in response:
        raise ValueError('MCP protocol')
    result = response['result']
    if result.get('isError'):
        return dict(error='session' if '开启本次连接' in str(result) else 'unavailable')
    page = result.get('structuredContent') or json.loads(result['content'][0]['text'])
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
        items.append(item)
    count = len(page['items'])
    offset = page['offset'] + count
    more = bool(page['has_more'] and count and offset <= 1000)
    return dict(items=items, folders=[], engine='YouDoo Sound', mode='ai',
                offset=page['offset'], nextOffset=offset if more else None, has_more=more,
                fallback=page.get('fallback'), skipped=count - len(items),
                truncated=bool(page.get('truncated') or (page['has_more'] and not more)))
