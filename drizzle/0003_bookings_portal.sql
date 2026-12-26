CREATE TABLE bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL DEFAULT 'individual',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  service_type TEXT NOT NULL DEFAULT 'apartment',
  address TEXT NOT NULL,
  size_sqm INTEGER,
  rooms_count INTEGER,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  offer_price_sek INTEGER,
  offer_message TEXT NOT NULL DEFAULT '',
  assignment_id INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE assignments ADD COLUMN booking_id INTEGER;
