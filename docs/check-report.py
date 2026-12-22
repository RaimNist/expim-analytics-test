import sqlite3
from pathlib import Path

directory = Path(__file__).resolve().parent
db = sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys = ON')
db.executescript((directory / 'schema.sql').read_text(encoding='utf-8'))

db.executemany('INSERT INTO products VALUES (?, ?, ?)', [
    ('a', 'A', 'Товар А'), ('b', 'B', 'Товар Б'),
])
db.executemany('INSERT INTO marketplace_accounts VALUES (?, ?, ?)', [
    ('o', 'Ozon', 'oz'), ('w', 'WB', 'wb'),
])
db.executemany('INSERT INTO marketplace_listings VALUES (?, ?, ?, ?)', [
    ('oa', 'o', 'a', 'oa'), ('wa', 'w', 'a', 'wa'), ('ob', 'o', 'b', 'ob'),
])
db.executemany('INSERT INTO receipt_lots VALUES (?, ?, ?, ?, ?)', [
    ('r1', 'a', '2026-12-01', 1, 80000),
    ('r2', 'a', '2026-12-03', 3, 100000),
    ('r3', 'b', '2026-12-04', 5, 60000),
])
db.executemany('INSERT INTO sales VALUES (?, ?, ?, ?, ?, ?)', [
    ('s1', 'oa', None, '2026-12-05', 2, 150000),
    ('s2', 'wa', None, '2026-12-06', 1, 150000),
    ('s3', 'ob', None, '2026-12-07', 2, 120000),
])
db.executemany('INSERT INTO fifo_allocations VALUES (?, ?, ?, ?)', [
    ('s1', 'r1', 1, 80000), ('s1', 'r2', 1, 100000),
    ('s2', 'r2', 1, 100000), ('s3', 'r3', 2, 60000),
])
for sale, listing, date, fees in [
    ('s1', 'oa', '2026-12-05', [30000, 10000, 15000]),
    ('s2', 'wa', '2026-12-06', [15000, 5000, 10000]),
    ('s3', 'ob', '2026-12-07', [24000, 12000, 8000]),
]:
    for category, expense in zip(('commission', 'logistics', 'advertising'), fees):
        db.execute(
            'INSERT INTO financial_operations VALUES (?, ?, ?, ?, ?, ?, ?)',
            (f'{sale}-{category}', listing, sale, None, date, category, expense),
        )

sql = (directory / 'report.sql').read_text(encoding='utf-8')


def report(start, end):
    return db.execute(sql, {'period_start': start, 'period_end': end}).fetchall()


rows = report('2026-12-01', '2026-12-31')
assert len(rows) == 3, rows
totals = tuple(sum(row[index] for row in rows) for index in range(3, 7))
assert totals == (690000, 400000, 129000, 161000), totals
assert report('2026-12-06', '2026-12-06') == [
    ('A', 'Товар А', 'WB', 150000, 100000, 30000, 20000, 13.33)
]

db.execute("INSERT INTO sale_returns VALUES ('ret', 's1', NULL, '2026-12-08', 1, 150000)")
db.execute("INSERT INTO return_allocations VALUES ('ret', 's1', 'r1', 1, 1, 80000)")
assert report('2026-12-08', '2026-12-08') == [
    ('A', 'Товар А', 'Ozon', -150000, -80000, 0, -70000, None)
]

print('SQLite: проверены исходный отчёт, фильтр по дате и возврат')
print('Выручка, себестоимость, расходы, прибыль (руб.):', *(amount // 100 for amount in totals))
