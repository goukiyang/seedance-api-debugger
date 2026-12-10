#!/usr/bin/env python3
"""Read only. Run on the server, or pipe this file to ssh ... python3 - --db ... ."""
import argparse
import datetime
import json
import sqlite3
import re
import urllib.request
import urllib.error
import time

parser = argparse.ArgumentParser()
parser.add_argument('--db', required=True)
parser.add_argument('--gateway', default='https://etc.seedance-api.net/server/api')
args = parser.parse_args()
connection = sqlite3.connect('file:' + args.db + '?mode=ro', uri=True)
connection.row_factory = sqlite3.Row
connection.execute('PRAGMA query_only=ON')
now = datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000
rows = connection.execute("""SELECT t.id, u.username, t.provider, t.local_status, t.error_code,
 t.created_at, t.frozen_cost, t.provider_task_id, t.provider_client_request_id,
 t.raw_status_response, t.credit_freeze_snapshot
 FROM VideoTask t LEFT JOIN User u ON u.id=coalesce(t.user_id,t.owner_user_id)
 WHERE t.local_status='submission_unknown' OR (t.error_code='IP_SUBMISSION_UNCONFIRMED'
 AND t.local_status NOT IN ('failed','succeeded','cancelled')) ORDER BY t.created_at""").fetchall()
result = []
for row in rows:
    task = dict(row)
    retry = connection.execute('SELECT value_json FROM PlatformSetting WHERE key=?',
        ('safe-generation-retry:task:v1:video:' + task['id'],)).fetchone()
    last = json.loads(retry[0])['attempts'][-1] if retry else None
    start = datetime.datetime.fromisoformat(last['startedAt'].replace('Z', '+00:00')).timestamp() * 1000 if last else task['created_at']
    lookup, provider_id, status = 'unsupported', task['provider_task_id'], None
    if task['provider'] == 'seedance' and not provider_id:
        key = last['key'] if last else task['provider_client_request_id'] or task['id']
        def query():
            request = urllib.request.Request(args.gateway + '/getResult', data=json.dumps({'clientRequestId': key}).encode(), headers={'Content-Type': 'application/json'})
            try:
                return urllib.request.urlopen(request, timeout=30)
            except urllib.error.HTTPError as error_response:
                if error_response.code != 404:
                    raise
                return error_response
        try:
            try:
                response = query()
            except urllib.error.HTTPError:
                raise
            with response:
                http_status = response.status
                body = response.read().decode()
                data = json.loads(body) if body.strip() else {}
            provider_id = data.get('id')
            status = data.get('status')
            error = data.get('error') if isinstance(data.get('error'), dict) else {}
            code = str(error.get('code', data.get('code', '')))
            message = str(error.get('message', data.get('message', '')))
            if status in ('failed', 'failure', 'cancelled', 'canceled', 'rejected', 'expired'):
                lookup = 'failed'
            elif provider_id:
                lookup = 'found'
            elif re.search(r'^(TaskNotFound|RequestNotFound)(\.|$)', code, re.I) or re.fullmatch(r'(?:(?:task|request|record) (?:does not exist|not found)|no such (?:task|request|record)|no (?:task|request|record) found|查无此单|任务不存在|未找到.{0,12}任务)[.!。！]?', message.strip(), re.I):
                lookup = 'not_found'
            elif http_status == 200 and not body.strip():
                # Same rule as reconciliation: a second blank reply confirms the relay has no record.
                time.sleep(5)
                with query() as again:
                    lookup = 'not_found' if again.status == 200 and not again.read().decode().strip() else 'indeterminate'
            else:
                lookup = 'indeterminate'
            if http_status == 404 and lookup != 'not_found':
                lookup, provider_id, status = 'query_error', None, None
        except Exception:
            lookup = 'query_error'
    expired = now - start >= 48 * 3600_000
    if task['provider'] != 'seedance' and not provider_id:
        lookup = 'never_acknowledged' if expired else 'unsupported'
    outcome = 'failed' if expired and not task['raw_status_response'] and lookup in ('not_found', 'failed', 'never_acknowledged') else 'recover_provider_task' if provider_id and lookup != 'failed' else 'pending'
    refunded = closed = 0
    if outcome == 'failed':
        for allocation in json.loads(task['credit_freeze_snapshot'] or '[]') or [{'source_type': 'balance', 'amount': task['frozen_cost'] or 0}]:
            if allocation['source_type'] == 'balance':
                refunded += allocation['amount']
                continue
            bucket = connection.execute('SELECT status,expires_at FROM CreditBucket WHERE id=?', (allocation.get('bucket_id'),)).fetchone()
            if bucket and bucket['status'] == 'active' and (not bucket['expires_at'] or bucket['expires_at'] > now):
                refunded += allocation['amount']
            else:
                closed += allocation['amount']
    result.append({'id': task['id'], 'username': task['username'], 'provider': task['provider'],
        'frozen': task['frozen_cost'], 'lookup': lookup, 'provider_task_id': provider_id, 'provider_status': status,
        'outcome': outcome, 'refund': round(refunded, 2), 'expired_closed': round(closed, 2), 'callback_evidence': bool(task['raw_status_response'])})
print(json.dumps({'observed_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'tasks': result,
    'summary': {'count': len(result), 'frozen': sum(row['frozen'] or 0 for row in result),
        'recover_provider_task': sum(row['outcome'] == 'recover_provider_task' for row in result),
        'failed': sum(row['outcome'] == 'failed' for row in result), 'pending': sum(row['outcome'] == 'pending' for row in result),
        'refund': sum(row['refund'] for row in result), 'expired_closed': sum(row['expired_closed'] for row in result)}}, ensure_ascii=False, indent=2))
