#!/usr/bin/env python3
"""Stage the reviewed additive work settings before the seamless release."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys


MIGRATION_SHA256 = 'd7061bd2b934bd2694aae7199acd21f2b69cb6f9b5931bdbc7c832196ddd6550'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def schema(db):
    return dict(db.execute("SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL"))


def verify_schema(db, expected, *, allow_absent=False):
    current = {name: sql for name, sql in schema(db).items() if name in expected}
    if not current and allow_absent:
        return False
    require(current == expected, 'Works plaza schema is missing, partial, or different')
    return True


def migrate(args, sql, expected):
    require(args.backup_dir is not None, '--backup-dir is required')
    free = os.statvfs(args.backup_dir.parent)
    require(free.f_bavail * free.f_frsize >= max(args.database.stat().st_size * 3, 1 << 30),
            'Insufficient backup space')
    args.backup_dir.mkdir(mode=0o700)
    backup_path = args.backup_dir / 'consistent-backup.sqlite'
    with closing(sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True)) as source:
        with closing(sqlite3.connect(backup_path)) as backup:
            os.chmod(backup_path, 0o600)
            source.backup(backup)
            require(backup.execute('PRAGMA integrity_check').fetchall() == [('ok',)], 'Backup integrity failed')
    with backup_path.open('rb') as backup:
        backup_sha = hashlib.file_digest(backup, 'sha256').hexdigest()
        os.fsync(backup.fileno())

    with closing(sqlite3.connect(args.database, timeout=5, isolation_level=None)) as live:
        live.execute('BEGIN IMMEDIATE')
        try:
            require(not verify_schema(live, expected, allow_absent=True), 'Works plaza schema changed after backup')
            before = schema(live)
            for statement in sql.split(';'):
                if statement.strip():
                    live.execute(statement)
            require(schema(live) == {**before, **expected}, 'Unexpected SQLite schema changes')
            require(live.total_changes == 0, 'Unexpected row changes')
            live.execute('COMMIT')
        except BaseException:
            live.execute('ROLLBACK')
            raise
    result = {'schemaReady': True, 'backupSha256': backup_sha, 'schemaObjects': len(expected),
              'businessRowsWritten': 0}
    (args.backup_dir / 'receipt.json').write_text(json.dumps(result) + '\n')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='action', required=True)
    for action in ('check-schema', 'migrate-schema'):
        command = commands.add_parser(action)
        command.add_argument('--database', required=True, type=Path)
        command.add_argument('--migration', required=True, type=Path)
        command.add_argument('--backup-dir', type=Path)
    args = parser.parse_args()
    require(args.database.is_file() and not args.database.is_symlink(), 'Expected a regular SQLite file')
    data = args.migration.read_bytes()
    require(hashlib.sha256(data).hexdigest() == MIGRATION_SHA256, 'Unreviewed works plaza SQL')
    sql = data.decode()
    with closing(sqlite3.connect(':memory:')) as fixture:
        fixture.executescript(sql)
        expected = schema(fixture)
    with closing(sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True)) as live:
        applied = verify_schema(live, expected, allow_absent=args.action == 'migrate-schema')
    result = {'schemaReady': True, 'schemaObjects': len(expected)}
    if args.action == 'migrate-schema':
        result = {**result, 'alreadyApplied': True, 'businessRowsWritten': 0} if applied else migrate(args, sql, expected)
    print(json.dumps(result))


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, sqlite3.Error) as error:
        sys.exit('Works plaza migration stopped: ' + str(error))
