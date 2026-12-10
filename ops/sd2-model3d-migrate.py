#!/usr/bin/env python3
"""Reviewed additive 3D migration; same staged interface as the existing API migrations."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def objects(db):
    return dict(db.execute("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'"))


def expected(migration):
    text = migration.read_text()
    require(hashlib.sha256(text.encode()).hexdigest() == MIGRATION_SHA256, 'Unreviewed migration bytes')
    with sqlite3.connect(':memory:') as reference:
        reference.executescript(text)
        return objects(reference)


def state(db, schema):
    actual = objects(db)
    present = set(actual) & set(schema)
    if not present:
        return 'absent'
    if present == set(schema) and all(actual[name] == sql for name, sql in schema.items()):
        return 'applied'
    return 'partial'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['check-schema', 'migrate-schema'])
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--migration', type=Path, required=True)
    parser.add_argument('--backup-dir', type=Path)
    args = parser.parse_args()
    require(args.database.is_absolute() and args.database.is_file() and not args.database.is_symlink(), 'Existing absolute regular database required')
    schema = expected(args.migration)
    with sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True, timeout=30) as db:
        current = state(db, schema)
    require(current != 'partial', 'Partial or conflicting schema; retain the current release')
    if args.action == 'check-schema' or current == 'applied':
        require(current == 'applied', '3D schema missing')
        print(json.dumps({'schemaReady': True, 'businessRowsWritten': 0, 'alreadyApplied': True}))
        return
    require(args.backup_dir is not None, '--backup-dir required')
    free = os.statvfs(args.backup_dir.parent)
    require(free.f_bavail * free.f_frsize >= max(args.database.stat().st_size * 3, 1 << 30), 'Insufficient backup space')
    args.backup_dir.mkdir(mode=0o700)
    backup_file = args.backup_dir / 'consistent-backup.sqlite'
    with sqlite3.connect(args.database, timeout=30) as source, sqlite3.connect(backup_file) as backup:
        os.chmod(backup_file, 0o600)
        source.backup(backup)
        require(backup.execute('PRAGMA integrity_check').fetchall() == [('ok',)], 'Backup integrity failed')
    sql = '\n'.join(line for line in args.migration.read_text().splitlines() if not line.strip().startswith('--'))
    with sqlite3.connect(args.database, timeout=30, isolation_level=None) as db:
        db.execute('BEGIN IMMEDIATE')
        try:
            require(state(db, schema) == 'absent', 'Schema changed; retry safely')
            before = objects(db)
            changes = db.total_changes
            for statement in sql.split(';'):
                if statement.strip():
                    db.execute(statement)
            after = objects(db)
            require(set(after) - set(before) == set(schema), 'Unexpected schema additions')
            require(all(after[name] == value for name, value in before.items()), 'Existing schema changed')
            require(state(db, schema) == 'applied' and db.total_changes == changes, 'Migration wrote business rows or is incomplete')
            db.execute('COMMIT')
        except BaseException:
            db.execute('ROLLBACK')
            raise
    receipt = {'schemaReady': True, 'businessRowsWritten': 0, 'backupSha256': hashlib.sha256(backup_file.read_bytes()).hexdigest()}
    (args.backup_dir / 'receipt.json').write_text(json.dumps(receipt))
    print(json.dumps(receipt))


MIGRATION_SHA256 = 'bd7acac06fc261ca5bf0796bea0d7e3a848c210b05567df2d6cdcf6115420ca5'

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        sys.exit('3D migration stopped: ' + str(error))
