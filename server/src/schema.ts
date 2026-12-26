import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const workers = sqliteTable("workers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  language: text("language", { enum: ["sv", "ar", "en"] }).notNull().default("sv"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const bookings = sqliteTable("bookings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerName: text("customer_name").notNull(),
  customerType: text("customer_type", { enum: ["individual", "company"] }).notNull().default("individual"),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  serviceType: text("service_type", { enum: ["room", "apartment", "office"] }).notNull().default("apartment"),
  address: text("address").notNull(),
  sizeSqm: integer("size_sqm"),
  roomsCount: integer("rooms_count"),
  date: text("date").notNull(),
  startTime: text("start_time").notNull().default("09:00"),
  notes: text("notes").notNull().default(""),
  status: text("status", {
    enum: ["new", "offer_sent", "accepted", "rejected", "assigned", "completed", "confirmed", "invoiced"],
  })
    .notNull()
    .default("new"),
  offerPriceSek: integer("offer_price_sek"),
  offerMessage: text("offer_message").notNull().default(""),
  assignmentId: integer("assignment_id"),
  confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
  invoiceNumber: text("invoice_number"),
  invoiceIssuedAt: integer("invoice_issued_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const assignments = sqliteTable("assignments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookingId: integer("booking_id"),
  customerName: text("customer_name").notNull(),
  address: text("address").notNull(),
  doorCode: text("door_code").notNull().default(""),
  date: text("date").notNull(), // YYYY-MM-DD
  startTime: text("start_time").notNull().default("09:00"),
  endTime: text("end_time").notNull().default(""),
  workerId: integer("worker_id"),
  notes: text("notes").notNull().default(""),
  status: text("status", { enum: ["scheduled", "checked_in", "done"] }).notNull().default("scheduled"),
  checkedInAt: integer("checked_in_at", { mode: "timestamp_ms" }),
  checkedOutAt: integer("checked_out_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const checklistItems = sqliteTable("checklist_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  assignmentId: integer("assignment_id").notNull(),
  roomKey: text("room_key").notNull(),
  labelKey: text("label_key"),
  customLabel: text("custom_label"),
  done: integer("done").notNull().default(0),
  doneAt: integer("done_at", { mode: "timestamp_ms" }),
  sort: integer("sort").notNull().default(0),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  assignmentId: integer("assignment_id").notNull(),
  sender: text("sender", { enum: ["employer", "worker"] }).notNull(),
  senderName: text("sender_name").notNull().default(""),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const photos = sqliteTable("photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  assignmentId: integer("assignment_id").notNull(),
  blobKey: text("blob_key").notNull(),
  caption: text("caption").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
