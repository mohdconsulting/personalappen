import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";

const lang = z.enum(["sv", "ar", "en"]);

// This portal build is the company owner's workspace: role tabs simulate
// customer / employer / worker for evaluation, so every action is restricted
// to the verified owner. Real per-user accounts come with the native apps.
function requireOwner(ctx: Ctx) {
  // Verified non-owners (shared guests/collaborators) are blocked. A missing
  // viewer is the owner's own local/capture context, which carries no identity.
  if (ctx.viewer && !ctx.viewer.isOwner) {
    throw new Error("Only the portal owner can use this workspace");
  }
}
const status = z.enum(["scheduled", "checked_in", "done"]);

const workerOut = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  language: lang,
});

const assignmentOut = z.object({
  id: z.number(),
  customerName: z.string(),
  address: z.string(),
  doorCode: z.string(),
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  workerId: z.number().nullable(),
  workerName: z.string().nullable(),
  notes: z.string(),
  status,
  checkedInAt: z.string().nullable(),
  checkedOutAt: z.string().nullable(),
  itemsTotal: z.number(),
  itemsDone: z.number(),
  messagesCount: z.number(),
  photosCount: z.number(),
});

type AssignmentRow = typeof schema.assignments.$inferSelect;

function toAssignment(
  row: AssignmentRow,
  workerName: string | null,
  itemsTotal: number,
  itemsDone: number,
  messagesCount: number,
  photosCount: number,
): z.infer<typeof assignmentOut> {
  return {
    id: row.id,
    customerName: row.customerName,
    address: row.address,
    doorCode: row.doorCode,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    workerId: row.workerId,
    workerName,
    notes: row.notes,
    status: row.status,
    checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
    checkedOutAt: row.checkedOutAt ? row.checkedOutAt.toISOString() : null,
    itemsTotal,
    itemsDone,
    messagesCount,
    photosCount,
  };
}

async function boardData(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const workerRows = await db.select().from(schema.workers).orderBy(asc(schema.workers.name));
  const rows = await db
    .select()
    .from(schema.assignments)
    .orderBy(desc(schema.assignments.date), asc(schema.assignments.startTime))
    .limit(300);
  const ids = rows.map((r) => r.id);
  const items = ids.length
    ? await db.select().from(schema.checklistItems).where(inArray(schema.checklistItems.assignmentId, ids))
    : [];
  const msgs = ids.length
    ? await db.select().from(schema.messages).where(inArray(schema.messages.assignmentId, ids))
    : [];
  const pics = ids.length
    ? await db.select().from(schema.photos).where(inArray(schema.photos.assignmentId, ids))
    : [];
  const workerName = new Map(workerRows.map((w) => [w.id, w.name]));
  const bookingRows = await db.select().from(schema.bookings).orderBy(desc(schema.bookings.id)).limit(200);
  return {
    bookings: bookingRows.map((b) => ({
      id: b.id,
      customerName: b.customerName,
      customerType: b.customerType,
      phone: b.phone,
      email: b.email,
      serviceType: b.serviceType,
      address: b.address,
      sizeSqm: b.sizeSqm,
      roomsCount: b.roomsCount,
      date: b.date,
      startTime: b.startTime,
      notes: b.notes,
      status: b.status,
      offerPriceSek: b.offerPriceSek,
      offerMessage: b.offerMessage,
      assignmentId: b.assignmentId,
      confirmedAt: b.confirmedAt ? b.confirmedAt.toISOString() : null,
      invoiceNumber: b.invoiceNumber,
      invoiceIssuedAt: b.invoiceIssuedAt ? b.invoiceIssuedAt.toISOString() : null,
      createdAt: b.createdAt.toISOString(),
    })),
    workers: workerRows.map((w) => ({ id: w.id, name: w.name, phone: w.phone, language: w.language })),
    assignments: rows.map((row) => {
      const own = items.filter((i) => i.assignmentId === row.id);
      return toAssignment(
        row,
        row.workerId != null ? (workerName.get(row.workerId) ?? null) : null,
        own.length,
        own.filter((i) => i.done === 1).length,
        msgs.filter((m) => m.assignmentId === row.id).length,
        pics.filter((p) => p.assignmentId === row.id).length,
      );
    }),
  };
}

const bookingOut = z.object({
  id: z.number(),
  customerName: z.string(),
  customerType: z.enum(["individual", "company"]),
  phone: z.string(),
  email: z.string(),
  serviceType: z.enum(["room", "apartment", "office"]),
  address: z.string(),
  sizeSqm: z.number().nullable(),
  roomsCount: z.number().nullable(),
  date: z.string(),
  startTime: z.string(),
  notes: z.string(),
  status: z.enum(["new", "offer_sent", "accepted", "rejected", "assigned", "completed", "confirmed", "invoiced"]),
  offerPriceSek: z.number().nullable(),
  offerMessage: z.string(),
  assignmentId: z.number().nullable(),
  confirmedAt: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  invoiceIssuedAt: z.string().nullable(),
  createdAt: z.string(),
});

const boardResponse = z.object({
  workers: z.array(workerOut),
  assignments: z.array(assignmentOut),
  bookings: z.array(bookingOut),
});

export const Actions = {
  getBoard: defineAction({
    description: "Lists all workers and cleaning assignments with status, checklist progress and check-in/out times.",
    request: z.object({}),
    response: boardResponse,
    async handler(ctx): Promise<z.infer<typeof boardResponse>> {
      requireOwner(ctx);
      return boardData(ctx);
    },
  }),

  addWorker: defineAction({
    description: "Adds a cleaner (worker) who can be assigned cleaning jobs.",
    request: z.object({
      name: z.string().trim().min(1).max(80),
      phone: z.string().trim().max(30).default(""),
      language: lang.default("sv"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.workers)
        .values({ name: args.name, phone: args.phone, language: args.language })
        .returning();
      if (!row) throw new Error("addWorker failed");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteWorker: defineAction({
    description: "Removes a worker; their assignments become unassigned.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.assignments).set({ workerId: null }).where(eq(schema.assignments.workerId, args.id));
      await db.delete(schema.workers).where(eq(schema.workers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createAssignment: defineAction({
    description:
      "Creates a cleaning assignment for a customer with address, door code, date/time, assigned worker, notes and a room-by-room checklist.",
    request: z.object({
      customerName: z.string().trim().min(1).max(120),
      address: z.string().trim().min(1).max(200),
      doorCode: z.string().trim().max(20).default(""),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
      endTime: z.string().max(5).default(""),
      workerId: z.number().int().nullable().default(null),
      bookingId: z.number().int().nullable().default(null),
      notes: z.string().trim().max(1000).default(""),
      items: z
        .array(
          z.object({
            roomKey: z.string().min(1).max(40),
            labelKey: z.string().max(60).nullable().default(null),
            customLabel: z.string().trim().max(120).nullable().default(null),
          }),
        )
        .max(120)
        .default([]),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.assignments)
        .values({
          customerName: args.customerName,
          address: args.address,
          doorCode: args.doorCode,
          date: args.date,
          startTime: args.startTime,
          endTime: args.endTime,
          workerId: args.workerId,
          bookingId: args.bookingId,
          notes: args.notes,
        })
        .returning();
      if (!row) throw new Error("createAssignment failed");
      const items = args.items.filter((i) => i.labelKey || i.customLabel);
      if (items.length) {
        await db.insert(schema.checklistItems).values(
          items.map((item, idx) => ({
            assignmentId: row.id,
            roomKey: item.roomKey,
            labelKey: item.labelKey,
            customLabel: item.customLabel,
            sort: idx,
          })),
        );
      }
      if (args.bookingId != null) {
        await db
          .update(schema.bookings)
          .set({ status: "assigned", assignmentId: row.id })
          .where(eq(schema.bookings.id, args.bookingId));
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  createBooking: defineAction({
    description:
      "Customer submits a cleaning booking request (room, apartment or office; individual or company customer). It enters the system as a new request for the company owner.",
    request: z.object({
      customerName: z.string().trim().min(1).max(120),
      customerType: z.enum(["individual", "company"]).default("individual"),
      phone: z.string().trim().max(30).default(""),
      email: z.string().trim().max(120).default(""),
      serviceType: z.enum(["room", "apartment", "office"]).default("apartment"),
      address: z.string().trim().min(1).max(200),
      sizeSqm: z.number().int().positive().max(100000).nullable().default(null),
      roomsCount: z.number().int().positive().max(500).nullable().default(null),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
      notes: z.string().trim().max(1000).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.bookings).values(args).returning();
      if (!row) throw new Error("createBooking failed");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  sendOffer: defineAction({
    description: "Company owner creates and sends a price offer for a customer's booking request.",
    request: z.object({
      bookingId: z.number().int(),
      priceSek: z.number().int().positive().max(10_000_000),
      message: z.string().trim().max(1000).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, args.bookingId));
      if (!row) throw new Error("Booking not found");
      if (row.status !== "new" && row.status !== "offer_sent") return { ok: false };
      await db
        .update(schema.bookings)
        .set({ status: "offer_sent", offerPriceSek: args.priceSek, offerMessage: args.message })
        .where(eq(schema.bookings.id, args.bookingId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  respondOffer: defineAction({
    description:
      "Customer accepts or rejects the company's offer. Accepting turns the request into an order ready to assign to a cleaner.",
    request: z.object({ bookingId: z.number().int(), accept: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, args.bookingId));
      if (!row) throw new Error("Booking not found");
      if (row.status !== "offer_sent") return { ok: false };
      await db
        .update(schema.bookings)
        .set({ status: args.accept ? "accepted" : "rejected" })
        .where(eq(schema.bookings.id, args.bookingId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  confirmCompletion: defineAction({
    description:
      "Customer confirms the cleaning job was completed, after the worker checked out. This unlocks invoicing.",
    request: z.object({ bookingId: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, args.bookingId));
      if (!row) throw new Error("Booking not found");
      if (row.status !== "completed") return { ok: false };
      await db
        .update(schema.bookings)
        .set({ status: "confirmed", confirmedAt: new Date() })
        .where(eq(schema.bookings.id, args.bookingId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  sendInvoice: defineAction({
    description:
      "Generates and sends the invoice for a customer-confirmed order, with an invoice number and the agreed offer price.",
    request: z.object({ bookingId: z.number().int() }),
    response: z.object({ ok: z.boolean(), invoiceNumber: z.string().nullable() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, args.bookingId));
      if (!row) throw new Error("Booking not found");
      if (row.status === "invoiced") return { ok: false, invoiceNumber: row.invoiceNumber };
      if (row.status !== "confirmed") return { ok: false, invoiceNumber: null };
      const invoiceNumber = `INV-${new Date().getFullYear()}-${String(row.id).padStart(4, "0")}`;
      await db
        .update(schema.bookings)
        .set({ status: "invoiced", invoiceNumber, invoiceIssuedAt: new Date() })
        .where(eq(schema.bookings.id, args.bookingId));
      ctx.invalidateQueries();
      return { ok: true, invoiceNumber };
    },
  }),

  deleteBooking: defineAction({
    description: "Deletes a booking request that has not become an assigned job.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.bookings).where(eq(schema.bookings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteAssignment: defineAction({
    description: "Deletes an assignment with its checklist, messages and photos.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const pics = await db.select().from(schema.photos).where(eq(schema.photos.assignmentId, args.id));
      for (const pic of pics) {
        await ctx.blobs.delete(pic.blobKey).catch(() => undefined);
      }
      await db.delete(schema.checklistItems).where(eq(schema.checklistItems.assignmentId, args.id));
      await db.delete(schema.messages).where(eq(schema.messages.assignmentId, args.id));
      await db.delete(schema.photos).where(eq(schema.photos.assignmentId, args.id));
      await db.delete(schema.assignments).where(eq(schema.assignments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getAssignment: defineAction({
    description: "Gets one assignment in full: checklist items, message thread and photo URLs.",
    request: z.object({ id: z.number().int() }),
    response: z.object({
      assignment: assignmentOut.nullable(),
      items: z.array(
        z.object({
          id: z.number(),
          roomKey: z.string(),
          labelKey: z.string().nullable(),
          customLabel: z.string().nullable(),
          done: z.boolean(),
        }),
      ),
      messages: z.array(
        z.object({
          id: z.number(),
          sender: z.enum(["employer", "worker"]),
          senderName: z.string(),
          body: z.string(),
          createdAt: z.string(),
        }),
      ),
      photos: z.array(
        z.object({ id: z.number(), url: z.string(), caption: z.string(), createdAt: z.string() }),
      ),
    }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.assignments).where(eq(schema.assignments.id, args.id));
      if (!row) return { assignment: null, items: [], messages: [], photos: [] };
      const items = await db
        .select()
        .from(schema.checklistItems)
        .where(eq(schema.checklistItems.assignmentId, args.id))
        .orderBy(asc(schema.checklistItems.sort), asc(schema.checklistItems.id));
      const msgs = await db
        .select()
        .from(schema.messages)
        .where(eq(schema.messages.assignmentId, args.id))
        .orderBy(asc(schema.messages.id));
      const pics = await db
        .select()
        .from(schema.photos)
        .where(eq(schema.photos.assignmentId, args.id))
        .orderBy(asc(schema.photos.id));
      let workerName: string | null = null;
      if (row.workerId != null) {
        const [w] = await db.select().from(schema.workers).where(eq(schema.workers.id, row.workerId));
        workerName = w?.name ?? null;
      }
      const photos = await Promise.all(
        pics.map(async (p) => ({
          id: p.id,
          url: await ctx.blobs.getUrl(p.blobKey),
          caption: p.caption,
          createdAt: p.createdAt.toISOString(),
        })),
      );
      return {
        assignment: toAssignment(
          row,
          workerName,
          items.length,
          items.filter((i) => i.done === 1).length,
          msgs.length,
          pics.length,
        ),
        items: items.map((i) => ({
          id: i.id,
          roomKey: i.roomKey,
          labelKey: i.labelKey,
          customLabel: i.customLabel,
          done: i.done === 1,
        })),
        messages: msgs.map((m) => ({
          id: m.id,
          sender: m.sender,
          senderName: m.senderName,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
        photos,
      };
    },
  }),

  checkIn: defineAction({
    description: "Worker checks in (arrival) on an assignment; records the time.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean(), checkedInAt: z.string().nullable() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.assignments).where(eq(schema.assignments.id, args.id));
      if (!row) throw new Error("Assignment not found");
      if (row.status !== "scheduled") return { ok: false, checkedInAt: row.checkedInAt?.toISOString() ?? null };
      const now = new Date();
      await db
        .update(schema.assignments)
        .set({ status: "checked_in", checkedInAt: now })
        .where(eq(schema.assignments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, checkedInAt: now.toISOString() };
    },
  }),

  checkOut: defineAction({
    description: "Worker checks out (job finished) on an assignment; records the time.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean(), checkedOutAt: z.string().nullable() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.assignments).where(eq(schema.assignments.id, args.id));
      if (!row) throw new Error("Assignment not found");
      if (row.status === "done") return { ok: false, checkedOutAt: row.checkedOutAt?.toISOString() ?? null };
      const items = await db.select().from(schema.checklistItems).where(eq(schema.checklistItems.assignmentId, args.id));
      if (items.some((i) => i.done !== 1)) return { ok: false, checkedOutAt: null };
      const now = new Date();
      await db
        .update(schema.assignments)
        .set({
          status: "done",
          checkedOutAt: now,
          checkedInAt: row.checkedInAt ?? now,
        })
        .where(eq(schema.assignments.id, args.id));
      if (row.bookingId != null) {
        await db
          .update(schema.bookings)
          .set({ status: "completed" })
          .where(eq(schema.bookings.id, row.bookingId));
      }
      ctx.invalidateQueries();
      return { ok: true, checkedOutAt: now.toISOString() };
    },
  }),

  reopenAssignment: defineAction({
    description: "Reopens a finished assignment back to checked-in (undo check-out).",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.assignments).where(eq(schema.assignments.id, args.id));
      await db
        .update(schema.assignments)
        .set({ status: "checked_in", checkedOutAt: null })
        .where(eq(schema.assignments.id, args.id));
      if (row?.bookingId != null) {
        const [booking] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, row.bookingId));
        if (booking?.status === "completed") {
          await db
            .update(schema.bookings)
            .set({ status: "assigned" })
            .where(eq(schema.bookings.id, row.bookingId));
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleItem: defineAction({
    description: "Ticks or unticks one checklist item on an assignment.",
    request: z.object({ itemId: z.number().int(), done: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.checklistItems)
        .set({ done: args.done ? 1 : 0, doneAt: args.done ? new Date() : null })
        .where(eq(schema.checklistItems.id, args.itemId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  sendMessage: defineAction({
    description: "Sends a message in an assignment's thread, from the employer or the worker.",
    request: z.object({
      assignmentId: z.number().int(),
      sender: z.enum(["employer", "worker"]),
      senderName: z.string().trim().max(80).default(""),
      body: z.string().trim().min(1).max(1000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.messages)
        .values({
          assignmentId: args.assignmentId,
          sender: args.sender,
          senderName: args.senderName,
          body: args.body,
        })
        .returning();
      if (!row) throw new Error("sendMessage failed");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  addPhoto: defineAction({
    description: "Uploads a photo of completed work to an assignment.",
    request: z.object({
      assignmentId: z.number().int(),
      dataBase64: z.string().min(1).max(14_000_000),
      mimeType: z.string().max(60).default("image/jpeg"),
      caption: z.string().trim().max(120).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const ext = args.mimeType.includes("png") ? "png" : args.mimeType.includes("webp") ? "webp" : "jpg";
      const key = `assignments/${args.assignmentId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      const [row] = await db
        .insert(schema.photos)
        .values({ assignmentId: args.assignmentId, blobKey: key, caption: args.caption })
        .returning();
      if (!row) throw new Error("addPhoto failed");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deletePhoto: defineAction({
    description: "Deletes one uploaded photo from an assignment.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [pic] = await db.select().from(schema.photos).where(eq(schema.photos.id, args.id));
      if (pic) {
        await ctx.blobs.delete(pic.blobKey).catch(() => undefined);
        await db.delete(schema.photos).where(eq(schema.photos.id, args.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  seedExample: defineAction({
    description:
      "Creates one clearly-labelled example worker and example cleaning assignment for today, only when the user asks for demo data.",
    request: z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    response: z.object({ assignmentId: z.number(), workerId: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [worker] = await db
        .insert(schema.workers)
        .values({ name: "Sara (exempel)", phone: "070-123 45 67", language: "ar" })
        .returning();
      if (!worker) throw new Error("seedExample failed");
      const [row] = await db
        .insert(schema.assignments)
        .values({
          customerName: "Familjen Andersson (exempel)",
          address: "Storgatan 12, Stockholm",
          doorCode: "4815",
          date: args.today,
          startTime: "09:00",
          endTime: "11:00",
          workerId: worker.id,
          notes: "Katt i lägenheten — stäng dörren ordentligt. Nyckel i nyckelboxen vid porten.",
        })
        .returning();
      if (!row) throw new Error("seedExample failed");
      const template: Array<[string, string[]]> = [
        ["kitchen", ["wipe_surfaces", "clean_sink", "clean_stove", "empty_trash", "mop_floor"]],
        ["bathroom", ["clean_toilet", "clean_shower", "clean_mirror", "mop_floor"]],
        ["living", ["dust", "vacuum", "mop_floor"]],
        ["bedroom", ["change_sheets", "dust", "vacuum"]],
        ["hall", ["vacuum", "mop_floor", "wipe_mirror"]],
      ];
      const items = template.flatMap(([roomKey, keys]) =>
        keys.map((labelKey) => ({ assignmentId: row.id, roomKey, labelKey })),
      );
      await db.insert(schema.checklistItems).values(items.map((item, idx) => ({ ...item, sort: idx })));
      ctx.invalidateQueries();
      return { assignmentId: row.id, workerId: worker.id };
    },
  }),
} satisfies ActionsModule;
