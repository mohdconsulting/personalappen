ALTER TABLE bookings ADD COLUMN confirmed_at INTEGER;
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN invoice_number TEXT;
--> statement-breakpoint
ALTER TABLE bookings ADD COLUMN invoice_issued_at INTEGER;
