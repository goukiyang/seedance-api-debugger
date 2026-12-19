#!/usr/bin/env python3
"""Explicitly authorized, potentially billable image API client. No key is persisted.

Resumable: the state file keeps the original request id, input and quote, so a rerun with the same
arguments only queries the original request and never submits a second paid generation.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


def api_failure(error):
    try:
        detail = json.load(error)['error']
        if isinstance(detail.get('code'), str) and isinstance(detail.get('message'), str):
            return detail['code'], detail['message']
    except (ValueError, KeyError, TypeError, AttributeError):
        pass
    return 'UNKNOWN', f'HTTP {error.code}'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--list-models', action='store_true')
    parser.add_argument('--state', type=Path)
    parser.add_argument('--model')
    parser.add_argument('--prompt')
    parser.add_argument('--count', type=int, default=1)
    parser.add_argument('--quality')
    parser.add_argument('--resolution')
    parser.add_argument('--aspect-ratio', default='auto')
    parser.add_argument('--reference', action='append', type=Path, default=[], help='Reference image; repeatable.')
    parser.add_argument('--mime', default='image/png', help='MIME type of every --reference file.')
    parser.add_argument('--max-cost-points', type=float)
    parser.add_argument('--output-dir', type=Path)
    args = parser.parse_args()
    base = os.environ['SD2_API_BASE'].rstrip('/')
    key = os.environ['SD2_API_KEY']
    parsed = urllib.parse.urlparse(base)
    if parsed.scheme != 'https' or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path:
        raise SystemExit('SD2_API_BASE must be an HTTPS origin.')

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None  # Never forward credentials to another address.

    opener = urllib.request.build_opener(NoRedirect)

    def call(method, route, body=None, extra=None, stream=False):
        url = urllib.parse.urljoin(base + '/', route)
        target = urllib.parse.urlsplit(url)
        if target.scheme != 'https' or target.netloc != parsed.netloc or not target.path.startswith('/api/v1/') or target.fragment:
            raise ValueError('Invalid API route')
        headers = {'Authorization': 'Bearer ' + key, **(extra or {})}
        if isinstance(body, dict):
            body = json.dumps(body, ensure_ascii=False).encode()
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(url, data=body, method=method, headers=headers)
        response = opener.open(request, timeout=180)
        if stream:
            return response
        with response:
            return json.load(response)

    if args.list_models:
        print(json.dumps(call('GET', '/api/v1/images/models'), ensure_ascii=False, indent=2))
        return
    if not (args.state and args.model and args.prompt and args.max_cost_points and args.output_dir):
        raise SystemExit('Need --state, --model, --prompt, --max-cost-points and --output-dir (or --list-models).')

    def save():
        temporary = args.state.with_suffix(args.state.suffix + '.tmp')
        fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as handle:
            json.dump(state, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, args.state)

    def sha256(file):
        result = hashlib.sha256()
        with file.open('rb') as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b''):
                result.update(chunk)
        return result.hexdigest()

    intent = {'model': args.model, 'prompt': args.prompt, 'count': args.count, 'quality': args.quality,
              'resolution': args.resolution, 'aspect_ratio': args.aspect_ratio, 'max_cost_points': args.max_cost_points,
              'references': [sha256(file) for file in args.reference], 'mime': args.mime}
    state = json.loads(args.state.read_text()) if args.state.exists() else {
        'base': base, 'intent': intent, 'request_id': str(uuid.uuid4()), 'uploads': {}, 'assets': {}}
    if state['base'] != base or state['intent'] != intent:
        raise SystemExit('State belongs to a different request. Keep the original state and inputs.')
    save()

    if not state.get('submission_started'):
        for file, digest in zip(args.reference, intent['references']):
            if digest in state['assets']:
                continue
            if digest not in state['uploads']:
                upload = call('POST', '/api/v1/assets/uploads', {
                    'request_id': str(uuid.uuid4()), 'sha256': digest, 'size_bytes': file.stat().st_size,
                    'mime_type': args.mime, 'file_name': file.name})
                state['uploads'][digest] = upload['id']
                save()
            route = '/api/v1/assets/uploads/' + state['uploads'][digest]
            upload = call('POST', route + '/recover')
            if upload['status'] == 'prepared':
                with file.open('rb') as handle:
                    call('PUT', route + '/transfer', handle, {
                        'Content-Type': args.mime, 'Content-Length': str(file.stat().st_size),
                        'Upload-Nonce': upload['transfer_nonce']})
                upload = call('POST', route + '/complete')
            if upload['status'] != 'completed':
                raise SystemExit('Original upload is unresolved. Keep this state; no bytes were resent.')
            state['assets'][digest] = upload['asset']['id']
            save()
        if not state.get('quote_id'):
            image_input = {'model': args.model, 'prompt': args.prompt, 'count': args.count, 'aspect_ratio': args.aspect_ratio,
                           'reference_assets': [state['assets'][digest] for digest in intent['references']]}
            if args.quality:
                image_input['quality'] = args.quality
            if args.resolution:
                image_input['resolution'] = args.resolution
            quote = call('POST', '/api/v1/images/quotes', {'input': image_input, 'max_cost_points': args.max_cost_points})
            state.update(quote_id=quote['id'], input=quote['input'], quoted_points=quote['points'])
            save()
        state['submission_started'] = True  # Durable before the potentially billable POST.
        save()
        try:
            call('POST', '/api/v1/images/tasks', {'quote_id': state['quote_id'], 'input': state['input']},
                 {'Idempotency-Key': state['request_id'],
                  'X-Paid-Generation-Intent': 'user_authorized_real_provider',
                  'X-Paid-Generation-Reason': 'customer_authorized_image_generation'})
        except urllib.error.HTTPError as error:
            if error.code < 500:
                code, message = api_failure(error)
                if code in ('QUOTE_CHANGED', 'QUOTE_NOT_FOUND', 'ASSET_CHANGED', 'COST_CEILING'):
                    state['submission_started'] = False
                    state.pop('quote_id', None)
                    save()
                    print(f'{code}: {message}', file=sys.stderr)
                    return 1
                if code != 'IDEMPOTENCY_CONFLICT':
                    state['submission_started'] = False
                    save()
                    print(f'{code}: {message}', file=sys.stderr)
                    return 1
            print('Submission response unavailable; querying the original request only.', file=sys.stderr)
        except (urllib.error.URLError, TimeoutError):
            print('Submission response unavailable; querying the original request only.', file=sys.stderr)

    route = '/api/v1/images/requests/' + urllib.parse.quote(state['request_id'], safe='')
    deadline = time.monotonic() + 30 * 60
    while time.monotonic() < deadline:
        try:
            task = call('GET', route)
        except urllib.error.HTTPError as error:
            if error.code == 429:
                time.sleep(max(5, int(error.headers.get('Retry-After', '60'))))
                continue
            if error.code == 404:
                raise SystemExit('Original request not found yet. Do not change ID or submit again; keep this state for recovery.')
            raise
        state['task_id'] = task['id']
        save()
        if task['completed_at'] or task.get('review_required'):
            args.output_dir.mkdir(parents=True, exist_ok=True)
            saved = 0
            for image in task['images']:
                if image.get('review_required') or image['status'] == 'failed':
                    print(f"Image {image['index'] + 1}: {(image.get('issue') or {}).get('code', '')} {image.get('error') or ''}")
                    continue
                content = image.get('links', {}).get('content') or image['content_url']
                if not content:
                    continue
                with call('GET', content, stream=True) as response:
                    kind = (response.headers.get('Content-Type') or 'image/png').split('/')[-1].replace('jpeg', 'jpg')
                    target = args.output_dir / f"{task['id']}-{image['index'] + 1}.{kind}"
                    partial = target.with_suffix(target.suffix + '.part')
                    fd = os.open(partial, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
                    with os.fdopen(fd, 'wb') as output:
                        while chunk := response.read(1024 * 1024):
                            output.write(chunk)
                        output.flush()
                        os.fsync(output.fileno())
                os.replace(partial, target)
                saved += 1
                print('Downloaded:', target)
            print(f"Task {task['status']}: {saved}/{len(task['images'])} images; fee {task['fee_status']}"
                  + (f", charged {task['charged_points']} points" if task['charged_points'] is not None else ''))
            if task.get('review_required'):
                print('The provider result needs review. Keep this state to query the same request.')
                return 2
            return 0 if saved else 1
        time.sleep(max(5, task.get('retry_after_seconds') or 5))
    raise SystemExit('Polling stopped after 30 minutes; request and fees are not cancelled. Run with the same state to query again.')


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except urllib.error.HTTPError as error:
        # Deliberately do not print request headers, URLs, or upstream exception details.
        code, message = api_failure(error)
        raise SystemExit(f'{code}: {message}')
