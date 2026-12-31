#!/usr/bin/env python3
"""Made-up wallet for the Google Play screenshots.

Writes the app's own storage database (AsyncStorage's RKStorage). Everything is
fictional: no real names, shops, brands, cards or balances.

    python3 marketing/play/sample_data.py RKStorage
"""
import json
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
# The emulator's clock is set to this moment, so the pictures never depend on the day they are taken.
NOW = datetime(2026, 12, 18, 18, 40, tzinfo=IST)


def iso(year, month, day, hour=12, minute=0):
    d = datetime(year, month, day, hour, minute, tzinfo=IST).astimezone(timezone.utc)
    return d.strftime('%Y-%m-%dT%H:%M:%S.000Z')


# (day, hour, category, amount, note). Negative amounts are spending.
DECEMBER = [
    (18, 13, 'Food', -280, 'Lunch'),
    (18, 9, 'Travel', -120, 'Metro'),
    (17, 19, 'Groceries', -1260, 'Vegetables and fruit'),
    (17, 11, 'Food', -180, 'Coffee and snack'),
    (16, 20, 'Shopping', -1899, 'Winter jacket'),
    (15, 18, 'Fuel', -900, ''),
    (14, 21, 'Entertainment', -650, 'Movie night'),
    (14, 13, 'Food', -980, 'Family lunch'),
    (13, 17, 'Groceries', -1480, 'Weekly shop'),
    (12, 10, 'Freelance', 12000, 'Design work'),
    (11, 14, 'Food', -260, 'Lunch'),
    (10, 18, 'Health', -720, 'Pharmacy'),
    (9, 9, 'Travel', -240, 'Cab'),
    (8, 12, 'Food', -310, 'Lunch'),
    (7, 19, 'Bills', -1240, 'Electricity'),
    (6, 17, 'Groceries', -1620, 'Weekly shop'),
    (5, 9, 'Bills', -799, 'Internet'),
    (4, 20, 'Food', -540, 'Dinner'),
    (3, 16, 'Education', -1200, 'Books'),
    (2, 9, 'Travel', -450, 'Train pass'),
    (1, 10, 'Rent', -14000, 'Rent'),
    (1, 9, 'Salary', 65000, 'December salary'),
]
# Earlier months: month -> spending per category, so the trend chart has a history.
EARLIER = {
    11: {'Rent': 14000, 'Groceries': 5900, 'Food': 4300, 'Bills': 2150, 'Shopping': 3600, 'Travel': 1500, 'Fuel': 1800},
    10: {'Rent': 14000, 'Groceries': 6200, 'Food': 5100, 'Bills': 2080, 'Shopping': 6400, 'Travel': 2100, 'Fuel': 1700},
    9: {'Rent': 14000, 'Groceries': 5600, 'Food': 3900, 'Bills': 2240, 'Shopping': 2200, 'Travel': 1300, 'Fuel': 1600},
    8: {'Rent': 14000, 'Groceries': 5800, 'Food': 4700, 'Bills': 2310, 'Shopping': 4100, 'Travel': 3900, 'Fuel': 2000},
}


def transactions():
    out = []

    def add(date, category, amount, note):
        out.append({'id': f'sample-{len(out)}', 'type': 'income' if amount > 0 else 'expense', 'category': category,
                    'amount': amount, 'note': note, 'date': date, 'recurring': None})

    for day, hour, category, amount, note in DECEMBER:
        add(iso(2026, 12, day, hour, 15), category, amount, note)
    for month, spending in EARLIER.items():
        for i, (category, amount) in enumerate(spending.items()):
            add(iso(2026, month, 3 + i * 3, 13), category, -amount, '')
        add(iso(2026, month, 1, 9), 'Salary', 65000, 'Salary')
    return out


def bills():
    # Plain icons only, taken from the app's generic presets.
    rows = [
        ('Rent', 14000, 1, 'home', '#38BDF8', 'Rent', True),
        ('Internet', 799, 5, 'wifi', '#A78BFA', 'Bills', True),
        ('Electricity', 1240, 7, 'flash', '#FCD34D', 'Bills', True),
        ('Phone', 349, 20, 'phone-portrait', '#94A3B8', 'Bills', False),
        ('Gym', 1100, 22, 'barbell', '#C084FC', 'Health', False),
        ('Insurance', 1850, 27, 'shield-checkmark', '#14B8A6', 'Health', False),
    ]
    out = []
    for i, (name, amount, due, icon, color, category, paid) in enumerate(rows):
        # A bill whose day has passed is next due in January, so mark both months.
        months = {m: {'paidAt': iso(2026, 12, due, 9), 'txId': f'sample-bill-{i}'} for m in ('2026-12', '2027-01')} if paid else {}
        out.append({'id': f'bill-{i}', 'name': name, 'amount': amount, 'dueDay': due, 'cycle': 1, 'icon': icon, 'color': color,
                    'category': category, 'note': '', 'isActive': True, 'createdAt': iso(2026, 12, 1, 8), 'paidMonths': months})
    return out


def values():
    now_ms = str(int(NOW.timestamp() * 1000))
    return {
        'onboardingDone': 'true',
        'appTheme': 'dark',
        'currencyCode': 'INR',
        'notificationsEnabled': 'false',
        'pinEnabled': 'false',
        'transactions': json.dumps(transactions()),
        'monthlyBudget': '55000',
        'categoryBudgets': json.dumps({'Food': 5000, 'Groceries': 6000, 'Shopping': 3000, 'Travel': 2000}),
        'savingsGoals': json.dumps([
            {'id': 'goal-1', 'name': 'Goa trip', 'target': 30000, 'savedAmount': 18500, 'icon': 'airplane', 'color': '#4ECDC4', 'deadline': None},
            {'id': 'goal-2', 'name': 'New laptop', 'target': 60000, 'savedAmount': 21000, 'icon': 'laptop', 'color': '#FCD34D', 'deadline': None},
        ]),
        'savings_v1': json.dumps([{'id': 'saving-1', 'type': 'deposit', 'amount': 8000, 'note': 'Monthly savings', 'date': iso(2026, 12, 2, 10)}]),
        'bills_v2': json.dumps(bills()),
        'hideBalanceFeature': 'false',
        'dailySpendLimit': '0',
        # Card face only: there is no card number or CVV behind these. CARD shows no network logo.
        'cards_meta_v2': json.dumps([
            {'id': 'card-1', 'holderName': 'RAHUL SHARMA', 'expiry': '12/29', 'type': 'CARD', 'last4': '4832'},
            {'id': 'card-2', 'holderName': 'RAHUL SHARMA', 'expiry': '08/28', 'type': 'CARD', 'last4': '1076'},
        ]),
        # No backup or update messages over the screens.
        'thunder_last_backup_at': now_ms,
        'thunder_backup_reminder_dismissed_at': now_ms,
        'thunder_update_check': json.dumps({'checkedAt': int(now_ms), 'latestVersion': '', 'downloadUrl': ''}),
    }


def write(path):
    db = sqlite3.connect(path)
    db.execute('CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
    db.executemany('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?, ?)', values().items())
    db.execute('PRAGMA user_version = 1')
    db.commit()
    db.close()


if __name__ == '__main__':
    write(sys.argv[1])
