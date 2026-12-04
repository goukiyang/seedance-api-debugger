#!/usr/bin/env python3
"""Apply the reviewed additive image-API schema (0.154.0) with a consistent backup first.

Adds ApiKey.product and ApiQuote.product (default 'video'), the ApiImageRequest table and its indexes.
Existing rows are never written; older code ignores the new columns, so the old release keeps working
against the migrated database and a program rollback needs no database rollback.

Same interface as ops/sd2-customer-api-original.py, which the seamless engine calls:
  check-schema   --database DB --migration SQL                      -> {"schemaReady": true} or exit 1
  migrate-schema --database DB --migration SQL --backup-dir NEW_DIR  -> backup, apply, confirm (staged before delivery)
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys

NEW_OBJECTS = {
    'ApiImageRequest', 'ApiKey_customer_id_product_active_idx', 'ApiImageRequest_batch_id_key', 'ApiImageRequest_quote_id_key',
    'ApiImageRequest_customer_id_day_key_idx', 'ApiImageRequest_customer_id_month_key_idx',
    'ApiImageRequest_customer_id_agent_id_id_idx', 'ApiImageRequest_customer_id_request_id_key',
}
NEW_COLUMNS = {('ApiKey', 'product'), ('ApiQuote', 'product')}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1048576), b''):
            h.update(block)
    return h.hexdigest()


def schema(db):
    return {row[0]: (row[1], row[2], row[3]) for row in db.execute(
        "SELECT name,type,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name")}


def columns(db, table):
    return {row[1] for row in db.execute('PRAGMA table_info("' + table + '")')}


def counts(db):
    names = [n for (n,) in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    return {n: db.execute('SELECT COUNT(*) FROM "' + n.replace('"', '""') + '"').fetchone()[0] for n in names if n != 'ApiImageRequest'}


def state(db):
    present = NEW_OBJECTS & set(schema(db))
    cols = {(t, c) for (t, c) in NEW_COLUMNS if c in columns(db, t)}
    if present == NEW_OBJECTS and cols == NEW_COLUMNS:
        return 'applied'
    if not present and not cols:
        return 'absent'
    return 'partial'


def statements(sql):
    text = '\n'.join(line for line in sql.read_text().splitlines() if not line.strip().startswith('--'))
    items = [part.strip() for part in text.split(';') if part.strip()]
    allowed = (r'CREATE TABLE "ApiImageRequest" \(.*\)',
               r'ALTER TABLE "Api(Key|Quote)" ADD COLUMN "product" TEXT NOT NULL DEFAULT \'video\'',
               r'CREATE (UNIQUE )?INDEX "Api(ImageRequest|Key)_[a-z_]+" ON "Api(ImageRequest|Key)"\("[a-z_]+"(, "[a-z_]+")*\)')
    require(all(any(re.fullmatch(p, item, re.S) for p in allowed) for item in items), 'Migration contains an unreviewed statement')
    # Foreign-key actions (ON DELETE / ON UPDATE) are schema, not writes.
    body = re.sub(r'\bON (DELETE|UPDATE) (RESTRICT|CASCADE|SET NULL|NO ACTION)\b', '', '\n'.join(items))
    require(not re.search(r'\b(INSERT|UPDATE|DELETE|DROP|REPLACE|TRIGGER|ATTACH|RENAME)\b', body, re.I), 'Business writes are forbidden')
    return items


def check(args):
    statements(args.migration)
    with sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True, timeout=30) as db:
        require(state(db) == 'applied', 'Image API schema is missing or different')
    return {'schemaReady': True, 'schemaObjects': len(NEW_OBJECTS), 'columns': len(NEW_COLUMNS)}


def migrate(args):
    items = statements(args.migration)
    with sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True, timeout=30) as db:
        current = state(db)
    require(current != 'partial', 'Partial or conflicting schema exists; inspect before continuing')
    if current == 'applied':
        return {**check(args), 'alreadyApplied': True, 'businessRowsWritten': 0}
    require(args.backup_dir is not None, '--backup-dir is required to apply')
    free = os.statvfs(args.backup_dir.parent)
    require(free.f_bavail * free.f_frsize >= max(args.database.stat().st_size * 3, 1 << 30), 'Insufficient backup space')
    args.backup_dir.mkdir(mode=0o700)
    backup_file = args.backup_dir / 'consistent-backup.sqlite'
    with sqlite3.connect(args.database, timeout=30) as source, sqlite3.connect(backup_file) as backup:
        os.chmod(backup_file, 0o600)
        source.backup(backup)
        require(backup.execute('PRAGMA integrity_check').fetchall() == [('ok',)], 'Backup integrity failed')
        before_counts = counts(backup)
    with sqlite3.connect(args.database, timeout=30, isolation_level=None) as db:
        db.execute('BEGIN IMMEDIATE')
        try:
            require(state(db) == 'absent', 'Schema changed after backup')
            original = schema(db)
            require(counts(db) == before_counts, 'Rows changed after backup; retry when writes are quiet')
            changes = db.total_changes
            for item in items:
                db.execute(item)
            after = schema(db)
            require(set(after) - set(original) == NEW_OBJECTS, 'Unexpected schema additions')
            require(all(after[name] == value for name, value in original.items() if name not in ('ApiKey', 'ApiQuote')), 'Existing schema changed')
            require(state(db) == 'applied', 'Migration incomplete')
            require(counts(db) == before_counts and db.total_changes == changes, 'Existing rows changed')
            require(db.execute('SELECT COUNT(*) FROM "ApiKey" WHERE product <> \'video\'').fetchone()[0] == 0, 'Existing keys must stay video')
            db.execute('COMMIT')
        except BaseException:
            db.execute('ROLLBACK')
            raise
    receipt = {'schemaReady': True, 'backupSha256': digest(backup_file), 'businessRowsWritten': 0, 'tableCounts': before_counts,
               'at': datetime.datetime.now(datetime.timezone.utc).isoformat()}
    (args.backup_dir / 'receipt.json').write_text(json.dumps(receipt, indent=2))
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='action', required=True)
    for command in ('check-schema', 'migrate-schema'):
        action = commands.add_parser(command)
        action.add_argument('--database', required=True, type=Path)
        action.add_argument('--migration', required=True, type=Path)
        if command == 'migrate-schema':
            action.add_argument('--backup-dir', type=Path)
    args = parser.parse_args()
    require(not args.database.is_symlink() and args.database.is_file(), 'Database must be an existing regular file')
    print(json.dumps(check(args) if args.action == 'check-schema' else migrate(args)))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Never echo database contents or connection values.
        sys.exit('Image API migration stopped: ' + str(error))
