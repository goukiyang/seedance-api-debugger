#!/usr/bin/env python3
"""Stage the four additive AI Skill migrations as a single SQLite transaction."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys


MIGRATIONS = {
    '20261214090000_ai_skill_platform': 'e22e7e07ddb4937cbb6b5de4c0e20f8338d6aab3adee1b742ab2782697dd8a85',
    '20261214100000_ai_skill_reasoning': 'fa2687b82cba098c0478ff2aec3cafe05e2a465fc81bb464eb94eb1e6fcee1f7',
    '20261215100000_ai_skill_v1': 'e43199be7f29d569c8edb6709c19085b13ad019161a8b9f032771cb6f80ed0b9',
    '20261215102500_ai_skill_test_cases': '3a4f71708b29bb3e5e74e1058686ee26f77b41e810837f15afc5ebf14a38e2e5',
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def schema_objects(db):
    return dict(db.execute("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'"))


def approved_sql(entry):
    require(entry.is_absolute() and entry.name == 'migration.sql' and entry.parent.name in MIGRATIONS,
            'Unreviewed AI Skill migration path')
    batch = []
    for name, sha256 in MIGRATIONS.items():
        file = entry.parent.parent / name / 'migration.sql'
        raw = file.read_bytes()
        require(hashlib.sha256(raw).hexdigest() == sha256, f'Unreviewed migration bytes: {name}')
        batch.append(raw.decode('utf-8'))
    return '\n'.join(batch)


def statements(sql):
    pending = ''
    for line in sql.splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            yield pending
            pending = ''
    require(not pending.strip(), 'Incomplete SQL batch')


def schema_state(actual, expected):
    present = actual.keys() & expected.keys()
    if not present:
        return 'absent'
    if present == expected.keys() and all(actual[name] == ddl for name, ddl in expected.items()):
        return 'applied'
    return 'partial'


def migrate(database, backup_dir, sql, expected):
    require(backup_dir is not None, '--backup-dir required')
    free = os.statvfs(backup_dir.parent)
    require(free.f_bavail * free.f_frsize >= max(database.stat().st_size * 3, 1 << 30), 'Insufficient backup space')
    backup_dir.mkdir(mode=0o700)
    backup_path = backup_dir / 'consistent-backup.sqlite'
    with sqlite3.connect(database, timeout=30) as source, sqlite3.connect(backup_path) as backup:
        os.chmod(backup_path, 0o600)
        source.backup(backup)
        require(backup.execute('PRAGMA integrity_check').fetchall() == [('ok',)], 'Backup integrity failed')

    with sqlite3.connect(database, timeout=30, isolation_level=None) as db:
        db.execute('PRAGMA foreign_keys = ON')
        db.execute('BEGIN IMMEDIATE')
        try:
            before = schema_objects(db)
            require(schema_state(before, expected) == 'absent', 'Schema changed since backup; verify before retrying')
            for statement in statements(sql):
                db.execute(statement)
            after = schema_objects(db)
            require(after == {**before, **expected}, 'Existing schema changed or an expected object is missing')
            require(db.total_changes == 0, 'Migration wrote business rows')
            db.execute('COMMIT')
        except BaseException:
            db.execute('ROLLBACK')
            raise

    with backup_path.open('rb') as backup:
        checksum = hashlib.sha256()
        for block in iter(lambda: backup.read(1024 * 1024), b''):
            checksum.update(block)
    receipt = {'schemaReady': True, 'businessRowsWritten': 0, 'backupSha256': checksum.hexdigest()}
    (backup_dir / 'receipt.json').write_text(json.dumps(receipt))
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['check-schema', 'migrate-schema'])
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--migration', type=Path, required=True)
    parser.add_argument('--backup-dir', type=Path)
    args = parser.parse_args()
    require(args.database.is_absolute() and args.database.is_file() and not args.database.is_symlink(),
            'Existing absolute regular database required')
    sql = approved_sql(args.migration)
    with sqlite3.connect(':memory:') as reference:
        reference.executescript(sql)
        expected = schema_objects(reference)
    with sqlite3.connect(args.database.as_uri() + '?mode=ro', uri=True, timeout=30) as db:
        current = schema_state(schema_objects(db), expected)
    require(current != 'partial', 'Partial or conflicting AI Skill schema; retain the current release')
    if current == 'applied':
        receipt = {'schemaReady': True, 'businessRowsWritten': 0, 'alreadyApplied': True}
    else:
        require(args.action == 'migrate-schema', 'AI Skill schema missing')
        receipt = migrate(args.database, args.backup_dir, sql, expected)
    print(json.dumps(receipt))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        sys.exit('AI Skill migration stopped: ' + str(error))
