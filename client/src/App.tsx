import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { ITEM_LABELS, LANGS, ROOMS, STRINGS, itemLabel, roomLabel, type Lang } from "./i18n";

type Board = ApiResponse<typeof api, "getBoard">;
type Assignment = Board["assignments"][number];
type Worker = Board["workers"][number];
type JobDetail = ApiResponse<typeof api, "getAssignment">;
type Role = "customer" | "employer" | "worker";
type Booking = Board["bookings"][number];
type View = { kind: "home" } | { kind: "job"; id: number } | { kind: "new"; booking?: Booking };

const LOCALES: Record<Lang, string> = { ar: "ar-IQ", sv: "sv-SE", en: "en-GB" };

function todayStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fmtDate(dateStr: string, lang: Lang): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short", day: "numeric", month: "short" }).format(
    new Date(y, m - 1, d),
  );
}

function fmtClock(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function durationLabel(a: Assignment, t: Record<string, string>): string | null {
  if (!a.checkedInAt || !a.checkedOutAt) return null;
  const mins = Math.max(0, Math.round((new Date(a.checkedOutAt).getTime() - new Date(a.checkedInAt).getTime()) / 60000));
  if (mins < 60) return `${mins} ${t.minutes}`;
  const h = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${h} ${t.hours} ${rest} ${t.minutes}` : `${h} ${t.hours}`;
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("personalappen-lang");
    return saved === "sv" || saved === "en" || saved === "ar" ? saved : "ar";
  });
  const [role, setRole] = useState<Role>("employer");
  const [view, setView] = useState<View>({ kind: "home" });
  const [selfId, setSelfId] = useState<number | null>(null);
  const t = STRINGS[lang];
  const rtl = lang === "ar";

  const board = useQuery({ queryKey: ["board"], queryFn: () => api.getBoard({}) });

  const changeLang = (next: Lang) => {
    setLang(next);
    localStorage.setItem("personalappen-lang", next);
  };

  return (
    <div dir={rtl ? "rtl" : "ltr"} lang={lang} className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
          <div className="flex overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface)]" role="group" aria-label="Language">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => changeLang(l.code)}
                aria-pressed={lang === l.code}
                className={`px-3 py-1.5 text-sm font-semibold ${
                  lang === l.code ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <div className="ms-auto flex overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface)]" role="group" aria-label="Role">
            {(["customer", "employer", "worker"] as Role[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRole(r);
                  setView({ kind: "home" });
                }}
                aria-pressed={role === r}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-semibold ${
                  role === r ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"
                }`}
              >
                {r === "employer" ? <Users size={16} /> : <User size={16} />}
                {r === "employer" ? t.employer : r === "worker" ? t.worker : t.customerRole}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16">
        <p className="mt-3 rounded-xl bg-[var(--surface-alt)] px-3.5 py-2 text-center text-xs font-semibold text-[var(--dim)]">{t.platformNote}</p>
        {board.isPending && <p className="py-16 text-center text-[var(--dim)]">{t.loading}</p>}
        {board.error && (
          <div className="py-16 text-center">
            <p className="text-[var(--coral)]">{t.loadError}</p>
            <button
              type="button"
              onClick={() => board.refetch()}
              className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)]"
            >
              {t.retry}
            </button>
          </div>
        )}
        {board.data && view.kind === "home" && role === "customer" && (
          <CustomerHome data={board.data} lang={lang} t={t} onOpenJob={(id) => setView({ kind: "job", id })} />
        )}
        {board.data && view.kind === "home" && role === "employer" && (
          <EmployerHome
            data={board.data}
            lang={lang}
            t={t}
            onOpen={(id) => setView({ kind: "job", id })}
            onNew={() => setView({ kind: "new" })}
            onAssign={(booking) => setView({ kind: "new", booking })}
          />
        )}
        {board.data && view.kind === "home" && role === "worker" && (
          <WorkerHome
            data={board.data}
            lang={lang}
            t={t}
            selfId={selfId}
            onPickSelf={(id, workerLang) => {
              setSelfId(id);
              changeLang(workerLang);
            }}
            onOpen={(id) => setView({ kind: "job", id })}
          />
        )}
        {board.data && view.kind === "new" && (
          <NewAssignment
            workers={board.data.workers}
            booking={view.booking}
            lang={lang}
            t={t}
            rtl={rtl}
            onBack={() => setView({ kind: "home" })}
            onCreated={(id) => setView({ kind: "job", id })}
          />
        )}
        {view.kind === "job" && (
          <JobView
            id={view.id}
            role={role}
            lang={lang}
            t={t}
            rtl={rtl}
            selfName={board.data?.workers.find((w) => w.id === selfId)?.name ?? ""}
            onBack={() => setView({ kind: "home" })}
          />
        )}
        <p className="mt-12 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--dim)]">{t.platformNote}</p>
      </main>
    </div>
  );
}

function StatusChip({ status, t }: { status: Assignment["status"]; t: Record<string, string> }) {
  const styles: Record<Assignment["status"], string> = {
    scheduled: "bg-[var(--coral-bg)] text-[var(--coral)]",
    checked_in: "bg-[var(--amber-bg)] text-[var(--amber)]",
    done: "bg-[var(--green-bg)] text-[var(--green)]",
  };
  const labels: Record<Assignment["status"], string> = {
    scheduled: t.scheduled ?? "",
    checked_in: t.checkedIn ?? "",
    done: t.done ?? "",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${styles[status]}`}>
      {status === "done" && <CheckCircle2 size={14} />}
      {status === "checked_in" && <Clock size={14} />}
      {labels[status]}
    </span>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  if (total === 0) return null;
  const pct = Math.round((done / total) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-alt)]">
        <div
          className="h-full rounded-full bg-[var(--green)] transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs font-bold tabular-nums text-[var(--dim)]">
        {done}/{total}
      </span>
    </div>
  );
}

function AssignmentCard({
  a,
  lang,
  t,
  showWorker,
  onOpen,
}: {
  a: Assignment;
  lang: Lang;
  t: Record<string, string>;
  showWorker: boolean;
  onOpen: (id: number) => void;
}) {
  const dur = durationLabel(a, t);
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-start shadow-sm active:scale-[0.99]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{a.customerName}</p>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-[var(--dim)]">
            <MapPin size={14} className="shrink-0" />
            <span className="truncate">{a.address}</span>
          </p>
        </div>
        <StatusChip status={a.status} t={t} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold tabular-nums">
          {fmtDate(a.date, lang)} · {a.startTime}
          {a.endTime ? `–${a.endTime}` : ""}
        </span>
        {showWorker && (
          <span className={a.workerName ? "font-semibold" : "font-semibold text-[var(--coral)]"}>
            {a.workerName ?? t.unassigned}
          </span>
        )}
        {a.checkedInAt && (
          <span className="tabular-nums text-[var(--dim)]">
            {t.checkedInAt} {fmtClock(a.checkedInAt, lang)}
            {a.checkedOutAt ? ` · ${t.checkedOutAt} ${fmtClock(a.checkedOutAt, lang)}` : ""}
            {dur ? ` · ${dur}` : ""}
          </span>
        )}
        {(a.messagesCount > 0 || a.photosCount > 0) && (
          <span className="flex items-center gap-3 text-[var(--dim)]">
            {a.messagesCount > 0 && (
              <span className="flex items-center gap-1">
                <MessageCircle size={15} /> {a.messagesCount}
              </span>
            )}
            {a.photosCount > 0 && (
              <span className="flex items-center gap-1">
                <Camera size={15} /> {a.photosCount}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="mt-3">
        <ProgressBar done={a.itemsDone} total={a.itemsTotal} />
      </div>
    </button>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-2 mt-7 text-base font-extrabold">{children}</h2>;
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--accent)]";
const labelCls = "mb-1 block text-sm font-bold";

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["board"] });
    qc.invalidateQueries({ queryKey: ["job"] });
  };
}

function serviceLabel(b: Booking, t: Record<string, string>): string {
  return b.serviceType === "office" ? (t.officeService ?? "") : b.serviceType === "room" ? (t.roomService ?? "") : (t.apartmentService ?? "");
}

function bookingStatusChip(b: Booking, t: Record<string, string>) {
  const map: Record<Booking["status"], [string, string]> = {
    new: [t.statusNew ?? "", "bg-[var(--coral-bg)] text-[var(--coral)]"],
    offer_sent: [t.statusOffer ?? "", "bg-[var(--amber-bg)] text-[var(--amber)]"],
    accepted: [t.statusAccepted ?? "", "bg-[var(--green-bg)] text-[var(--green)]"],
    rejected: [t.statusRejected ?? "", "bg-[var(--surface-alt)] text-[var(--dim)]"],
    assigned: [t.statusAssigned ?? "", "bg-[var(--green-bg)] text-[var(--green)]"],
    completed: [t.statusCompleted ?? "", "bg-[var(--amber-bg)] text-[var(--amber)]"],
    confirmed: [t.statusConfirmed ?? "", "bg-[var(--green-bg)] text-[var(--green)]"],
    invoiced: [t.statusInvoiced ?? "", "bg-[var(--surface-alt)] text-[var(--accent)]"],
  };
  const [label, cls] = map[b.status];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{label}</span>;
}

function BookingSummary({ b, lang, t }: { b: Booking; lang: Lang; t: Record<string, string> }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className="text-lg font-bold">
          {b.customerName}
          <span className="ms-2 text-sm font-semibold text-[var(--dim)]">
            {b.customerType === "company" ? t.company : t.individual}
          </span>
        </p>
        {bookingStatusChip(b, t)}
      </div>
      <p className="mt-1 flex items-center gap-1 text-sm text-[var(--dim)]">
        <MapPin size={14} className="shrink-0" /> {b.address}
      </p>
      <p className="mt-1.5 text-sm font-semibold">
        {serviceLabel(b, t)}
        {b.sizeSqm ? ` · ${b.sizeSqm} m²` : ""}
        {b.roomsCount ? ` · ${b.roomsCount} ${t.roomsCount}` : ""} · {fmtDate(b.date, lang)} {b.startTime}
      </p>
      {(b.phone || b.email) && (
        <p className="mt-1 text-sm text-[var(--dim)]" dir="ltr">
          {[b.phone, b.email].filter(Boolean).join(" · ")}
        </p>
      )}
      {b.notes && <p className="mt-2 rounded-xl bg-[var(--surface-alt)] p-3 text-sm">{b.notes}</p>}
    </div>
  );
}

function CustomerHome({
  data,
  lang,
  t,
  onOpenJob,
}: {
  data: Board;
  lang: Lang;
  t: Record<string, string>;
  onOpenJob: (id: number) => void;
}) {
  const invalidate = useInvalidate();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [customerType, setCustomerType] = useState<"individual" | "company">("individual");
  const [serviceType, setServiceType] = useState<"room" | "apartment" | "office">("apartment");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [sizeSqm, setSizeSqm] = useState("");
  const [roomsCount, setRoomsCount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState("09:00");
  const [notes, setNotes] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api.createBooking({
        customerName: name.trim(),
        customerType,
        phone: phone.trim(),
        email: email.trim(),
        serviceType,
        address: address.trim(),
        sizeSqm: sizeSqm ? Number(sizeSqm) : null,
        roomsCount: roomsCount ? Number(roomsCount) : null,
        date,
        startTime: time,
        notes: notes.trim(),
      }),
    onSuccess: () => {
      setSent(true);
      setName("");
      setAddress("");
      setNotes("");
      invalidate();
    },
    onError: () => setError(t.saveError ?? ""),
  });

  const respond = useMutation({
    mutationFn: (args: { bookingId: number; accept: boolean }) => api.respondOffer(args),
    onSuccess: invalidate,
    onError: () => setError(t.saveError ?? ""),
  });
  const confirm = useMutation({
    mutationFn: (bookingId: number) => api.confirmCompletion({ bookingId }),
    onSuccess: invalidate,
    onError: () => setError(t.saveError ?? ""),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) {
      setError(t.required ?? "");
      return;
    }
    setError("");
    setSent(false);
    create.mutate();
  };

  const segBtn = (active: boolean) =>
    `flex-1 rounded-xl px-3 py-2.5 text-sm font-bold ${active ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`;

  return (
    <div className="pt-5">
      <h1 className="text-2xl font-extrabold">{t.bookCleaning}</h1>
      <p className="mt-1 text-[var(--dim)]">{t.bookIntro}</p>

      <form onSubmit={submit} className="mt-5 space-y-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <div>
          <span className={labelCls}>{t.customerType}</span>
          <div className="flex gap-2">
            <button type="button" className={segBtn(customerType === "individual")} onClick={() => setCustomerType("individual")}>
              {t.individual}
            </button>
            <button type="button" className={segBtn(customerType === "company")} onClick={() => setCustomerType("company")}>
              {t.company}
            </button>
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="bk-name">{t.companyName}</label>
          <input id="bk-name" {...FIELDS.createBooking.customerName} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="bk-phone">{t.phone}</label>
            <input id="bk-phone" {...FIELDS.createBooking.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </div>
          <div>
            <label className={labelCls} htmlFor="bk-email">{t.email}</label>
            <input id="bk-email" {...FIELDS.createBooking.email} className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" />
          </div>
        </div>
        <div>
          <span className={labelCls}>{t.serviceType}</span>
          <div className="flex gap-2">
            {(["room", "apartment", "office"] as const).map((s) => (
              <button key={s} type="button" className={segBtn(serviceType === s)} onClick={() => setServiceType(s)}>
                {s === "room" ? t.roomService : s === "apartment" ? t.apartmentService : t.officeService}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="bk-address">{t.address}</label>
          <input id="bk-address" {...FIELDS.createBooking.address} className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="bk-size">{t.sizeSqm}</label>
            <input id="bk-size" {...FIELDS.createBooking.sizeSqm} className={inputCls} value={sizeSqm} onChange={(e) => setSizeSqm(e.target.value)} inputMode="numeric" type="number" />
          </div>
          <div>
            <label className={labelCls} htmlFor="bk-rooms">{t.roomsCount}</label>
            <input id="bk-rooms" {...FIELDS.createBooking.roomsCount} className={inputCls} value={roomsCount} onChange={(e) => setRoomsCount(e.target.value)} inputMode="numeric" type="number" />
          </div>
          <div>
            <label className={labelCls} htmlFor="bk-date">{t.desiredDate}</label>
            <input id="bk-date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} type="date" />
          </div>
          <div>
            <label className={labelCls} htmlFor="bk-time">{t.desiredTime}</label>
            <input id="bk-time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} type="time" />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="bk-notes">{t.extraInfo}</label>
          <textarea id="bk-notes" {...FIELDS.createBooking.notes} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
        </div>
        {error && <p role="alert" className="font-semibold text-[var(--coral)]">{error}</p>}
        {sent && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-[var(--green-bg)] p-3 font-bold text-[var(--green)]">
            <CheckCircle2 size={20} /> {t.requestSent}
          </p>
        )}
        <button
          type="submit"
          disabled={create.isPending}
          className="w-full rounded-2xl bg-[var(--accent)] py-3.5 text-lg font-extrabold text-[var(--on-accent)] disabled:opacity-50"
        >
          {t.sendRequest}
        </button>
      </form>

      <SectionTitle>{t.myRequests ?? ""}</SectionTitle>
      {data.bookings.length === 0 && <p className="text-[var(--dim)]">{t.noRequests}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {data.bookings.map((b) => (
          <div key={b.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <BookingSummary b={b} lang={lang} t={t} />
            {b.offerPriceSek != null && (b.status === "offer_sent" || b.status === "accepted" || b.status === "assigned") && (
              <div className="mt-3 rounded-xl bg-[var(--amber-bg)] p-3.5">
                <p className="text-sm font-bold text-[var(--amber)]">{t.offerFromCompany}</p>
                <p className="text-3xl font-extrabold tabular-nums">
                  {b.offerPriceSek.toLocaleString(LOCALES[lang])} kr
                </p>
                {b.offerMessage && <p className="mt-1 text-sm">{b.offerMessage}</p>}
              </div>
            )}
            {b.status === "offer_sent" && (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ bookingId: b.id, accept: true })}
                  className="flex-1 rounded-2xl bg-[var(--green)] py-3 text-base font-extrabold text-white disabled:opacity-50"
                >
                  {t.accept}
                </button>
                <button
                  type="button"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ bookingId: b.id, accept: false })}
                  className="flex-1 rounded-2xl bg-[var(--surface-alt)] py-3 text-base font-extrabold text-[var(--coral)] disabled:opacity-50"
                >
                  {t.reject}
                </button>
              </div>
            )}
            {b.status === "completed" && (
              <div className="mt-3 rounded-xl bg-[var(--amber-bg)] p-3.5">
                <p className="text-sm font-semibold">{t.confirmIntro}</p>
                <button
                  type="button"
                  disabled={confirm.isPending}
                  onClick={() => confirm.mutate(b.id)}
                  className="mt-3 w-full rounded-2xl bg-[var(--green)] py-3.5 text-base font-extrabold text-white disabled:opacity-50"
                >
                  {t.confirmCompletion}
                </button>
              </div>
            )}
            {b.status === "confirmed" && (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--green-bg)] p-3.5 font-bold text-[var(--green)]">
                <CheckCircle2 size={20} /> {t.waitingInvoice}
              </p>
            )}
            {b.status === "invoiced" && (
              <div className="mt-3 rounded-xl border-2 border-[var(--accent)] bg-[var(--surface-alt)] p-4">
                <p className="text-sm font-extrabold uppercase tracking-wide text-[var(--accent)]">{t.invoice}</p>
                <div className="mt-2 space-y-1 text-sm">
                  <p className="flex justify-between">
                    <span className="text-[var(--dim)]">{t.invoiceNumber}</span>
                    <span className="font-bold tabular-nums" dir="ltr">{b.invoiceNumber}</span>
                  </p>
                  {b.invoiceIssuedAt && (
                    <p className="flex justify-between">
                      <span className="text-[var(--dim)]">{t.invoiceDate}</span>
                      <span className="font-bold">{fmtDate(b.invoiceIssuedAt.slice(0, 10), lang)}</span>
                    </p>
                  )}
                  <p className="flex justify-between border-t border-[var(--border)] pt-2 text-base">
                    <span className="font-bold">{t.amountToPay}</span>
                    <span className="font-extrabold tabular-nums">
                      {b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr
                    </span>
                  </p>
                </div>
              </div>
            )}
            {(b.status === "assigned" || b.status === "completed") && b.assignmentId != null && (
              <button
                type="button"
                onClick={() => onOpenJob(b.assignmentId ?? 0)}
                className="mt-3 w-full rounded-2xl bg-[var(--surface-alt)] py-3 font-extrabold text-[var(--accent)]"
              >
                {t.viewJob}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function OfferForm({ booking, t }: { booking: Booking; t: Record<string, string> }) {
  const invalidate = useInvalidate();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const send = useMutation({
    mutationFn: () => api.sendOffer({ bookingId: booking.id, priceSek: Number(price), message: message.trim() }),
    onSuccess: () => {
      setOpen(false);
      invalidate();
    },
    onError: () => setError(t.saveError ?? ""),
  });
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 w-full rounded-2xl bg-[var(--accent)] py-3 font-extrabold text-[var(--on-accent)]"
      >
        {t.createOffer}
      </button>
    );
  }
  return (
    <form
      className="mt-3 space-y-3 rounded-xl bg-[var(--surface-alt)] p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!price || Number(price) <= 0) {
          setError(t.required ?? "");
          return;
        }
        setError("");
        send.mutate();
      }}
    >
      <div>
        <label className={labelCls} htmlFor={`offer-price-${booking.id}`}>{t.priceSek}</label>
        <input
          id={`offer-price-${booking.id}`} {...FIELDS.sendOffer.priceSek}
          className={inputCls}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          type="number"
          inputMode="numeric"
         
          placeholder="1490"
        />
      </div>
      <div>
        <label className={labelCls} htmlFor={`offer-msg-${booking.id}`}>{t.offerMessage}</label>
        <textarea
          id={`offer-msg-${booking.id}`} {...FIELDS.sendOffer.message}
          className={inputCls}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={2}
         
        />
      </div>
      {error && <p role="alert" className="font-semibold text-[var(--coral)]">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={send.isPending}
          className="flex-1 rounded-2xl bg-[var(--accent)] py-3 font-extrabold text-[var(--on-accent)] disabled:opacity-50"
        >
          {t.sendOffer}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-2xl bg-[var(--surface)] px-4 font-bold text-[var(--dim)]">
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

function EmployerHome({
  data,
  lang,
  t,
  onOpen,
  onNew,
  onAssign,
}: {
  data: Board;
  lang: Lang;
  t: Record<string, string>;
  onOpen: (id: number) => void;
  onNew: () => void;
  onAssign: (booking: Booking) => void;
}) {
  const invalidate = useInvalidate();
  const today = todayStr();
  const todays = data.assignments.filter((a) => a.date === today);
  const upcoming = data.assignments.filter((a) => a.date > today);
  const earlier = data.assignments.filter((a) => a.date < today);
  const newRequests = data.bookings.filter((b) => b.status === "new");
  const awaiting = data.bookings.filter((b) => b.status === "offer_sent");
  const orders = data.bookings.filter((b) => b.status === "accepted");
  const awaitingConfirmation = data.bookings.filter((b) => b.status === "completed");
  const confirmed = data.bookings.filter((b) => b.status === "confirmed");
  const invoiced = data.bookings.filter((b) => b.status === "invoiced");

  const seed = useMutation({
    mutationFn: () => api.seedExample({ today }),
    onSuccess: (res) => {
      invalidate();
      onOpen(res.assignmentId);
    },
  });
  const delBooking = useMutation({
    mutationFn: (id: number) => api.deleteBooking({ id }),
    onSuccess: invalidate,
  });
  const invoice = useMutation({
    mutationFn: (bookingId: number) => api.sendInvoice({ bookingId }),
    onSuccess: invalidate,
  });

  const stats: Array<[string, number]> = [
    [t.jobsToday ?? "", todays.length],
    [t.workingNow ?? "", data.assignments.filter((a) => a.status === "checked_in").length],
    [t.finishedToday ?? "", todays.filter((a) => a.status === "done").length],
  ];

  return (
    <div className="pt-5">
      <div className="grid grid-cols-3 gap-2">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-center shadow-sm">
            <p className="text-3xl font-extrabold tabular-nums text-[var(--accent)]">{value}</p>
            <p className="text-xs font-bold text-[var(--dim)]">{label}</p>
          </div>
        ))}
      </div>

      {newRequests.length > 0 && (
        <>
          <SectionTitle>{`${t.newRequests} (${newRequests.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {newRequests.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border-2 border-[var(--coral)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <OfferForm booking={b} t={t} />
                <button
                  type="button"
                  onClick={() => delBooking.mutate(b.id)}
                  className="mt-2 flex items-center gap-1 px-1 text-sm font-semibold text-[var(--dim)]"
                >
                  <Trash2 size={15} /> {t.deleteRequest}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {awaiting.length > 0 && (
        <>
          <SectionTitle>{`${t.awaitingAnswer} (${awaiting.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {awaiting.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <p className="mt-2 text-lg font-extrabold tabular-nums">
                  {t.offerFromCompany}: {b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr
                </p>
                {b.offerMessage && <p className="text-sm text-[var(--dim)]">{b.offerMessage}</p>}
              </div>
            ))}
          </div>
        </>
      )}

      {orders.length > 0 && (
        <>
          <SectionTitle>{`${t.ordersToAssign} (${orders.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {orders.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border-2 border-[var(--green)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <p className="mt-2 text-lg font-extrabold tabular-nums">
                  {b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr
                </p>
                <button
                  type="button"
                  onClick={() => onAssign(b)}
                  className="mt-3 w-full rounded-2xl bg-[var(--green)] py-3.5 font-extrabold text-white"
                >
                  {t.assignToWorker}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {awaitingConfirmation.length > 0 && (
        <>
          <SectionTitle>{`${t.awaitingConfirmation} (${awaitingConfirmation.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {awaitingConfirmation.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <p className="mt-2 text-lg font-extrabold tabular-nums">{b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr</p>
              </div>
            ))}
          </div>
        </>
      )}

      {confirmed.length > 0 && (
        <>
          <SectionTitle>{`${t.confirmedOrders} (${confirmed.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {confirmed.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border-2 border-[var(--accent)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <p className="mt-2 text-lg font-extrabold tabular-nums">{b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr</p>
                <button
                  type="button"
                  disabled={invoice.isPending}
                  onClick={() => invoice.mutate(b.id)}
                  className="mt-3 w-full rounded-2xl bg-[var(--accent)] py-3.5 font-extrabold text-[var(--on-accent)] disabled:opacity-50"
                >
                  {t.sendInvoice}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {invoiced.length > 0 && (
        <>
          <SectionTitle>{`${t.invoicedOrders} (${invoiced.length})`}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {invoiced.map((b) => (
              <div key={b.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                <BookingSummary b={b} lang={lang} t={t} />
                <p className="mt-2 font-bold tabular-nums">
                  <span dir="ltr">{b.invoiceNumber}</span> · {b.offerPriceSek?.toLocaleString(LOCALES[lang])} kr
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={onNew}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-4 text-lg font-extrabold text-[var(--on-accent)] shadow-sm"
      >
        <Plus size={22} /> {t.newAssignment}
      </button>

      {data.assignments.length === 0 && (
        <div className="mt-6 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <Sparkles className="mx-auto text-[var(--accent)]" size={36} />
          <h2 className="mt-3 text-xl font-extrabold">{t.emptyTitle}</h2>
          <p className="mx-auto mt-1 max-w-sm text-[var(--dim)]">{t.emptyBody}</p>
          <button
            type="button"
            disabled={seed.isPending}
            onClick={() => seed.mutate()}
            className="mt-4 rounded-full bg-[var(--surface-alt)] px-5 py-2.5 font-extrabold text-[var(--accent)] disabled:opacity-50"
          >
            {t.tryExample}
          </button>
          <p className="mt-2 text-xs text-[var(--dim)]">{t.exampleHint}</p>
        </div>
      )}

      {todays.length > 0 && (
        <>
          <SectionTitle>{t.today ?? ""}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {todays.map((a) => (
              <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
      {upcoming.length > 0 && (
        <>
          <SectionTitle>{t.upcoming ?? ""}</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {upcoming.map((a) => (
              <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
      {earlier.length > 0 && (
        <>
          <SectionTitle>{t.earlier ?? ""}</SectionTitle>
          <div className="grid gap-3 opacity-80 lg:grid-cols-2">
            {earlier.map((a) => (
              <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker onOpen={onOpen} />
            ))}
          </div>
        </>
      )}

      <WorkersSection workers={data.workers} t={t} />
    </div>
  );
}

function WorkersSection({ workers, t }: { workers: Worker[]; t: Record<string, string> }) {
  const invalidate = useInvalidate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState<Lang>("ar");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addWorker({ name: name.trim(), phone: phone.trim(), language }),
    onSuccess: () => {
      setName("");
      setPhone("");
      invalidate();
    },
    onError: () => setError(t.saveError ?? ""),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteWorker({ id }),
    onSuccess: invalidate,
  });
  return (
    <div>
      <SectionTitle>{t.workers ?? ""}</SectionTitle>
      {workers.length === 0 && <p className="mb-3 text-[var(--dim)]">{t.noWorkersYet}</p>}
      <div className="space-y-2">
        {workers.map((w) => (
          <div key={w.id} className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)] font-extrabold text-[var(--accent)]">
              {w.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{w.name}</p>
              <p className="text-sm text-[var(--dim)]">
                {LANGS.find((l) => l.code === w.language)?.label}
                {w.phone ? ` · ${w.phone}` : ""}
              </p>
            </div>
            <button
              type="button"
              aria-label={`${t.deleteWorker}: ${w.name}`}
              onClick={() => del.mutate(w.id)}
              className="rounded-full p-2.5 text-[var(--dim)]"
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
      </div>
      <form
        className="mt-3 space-y-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) {
            setError(t.required ?? "");
            return;
          }
          setError("");
          add.mutate();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="w-name">{t.workerName}</label>
            <input id="w-name" {...FIELDS.addWorker.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="w-phone">{t.phone}</label>
            <input id="w-phone" {...FIELDS.addWorker.phone} className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="w-lang">{t.preferredLanguage}</label>
          <select id="w-lang" className={inputCls} value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </div>
        {error && <p role="alert" className="font-semibold text-[var(--coral)]">{error}</p>}
        <button type="submit" disabled={add.isPending} className="w-full rounded-2xl bg-[var(--surface-alt)] py-3 font-extrabold text-[var(--accent)] disabled:opacity-50">
          <Plus size={18} className="me-1 inline" /> {t.addWorker}
        </button>
      </form>
    </div>
  );
}

function WorkerHome({
  data,
  lang,
  t,
  selfId,
  onPickSelf,
  onOpen,
}: {
  data: Board;
  lang: Lang;
  t: Record<string, string>;
  selfId: number | null;
  onPickSelf: (id: number, lang: Lang) => void;
  onOpen: (id: number) => void;
}) {
  const today = todayStr();
  const mine = data.assignments.filter((a) => a.workerId === selfId);
  const todays = mine.filter((a) => a.date === today);
  const upcoming = mine.filter((a) => a.date > today);
  const earlier = mine.filter((a) => a.date < today);
  return (
    <div className="pt-5">
      <h1 className="text-2xl font-extrabold">{t.whoAreYou}</h1>
      {data.workers.length === 0 && <p className="mt-3 text-[var(--dim)]">{t.noWorkersWorker}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {data.workers.map((w) => (
          <button
            key={w.id}
            type="button"
            aria-pressed={selfId === w.id}
            onClick={() => onPickSelf(w.id, w.language)}
            className={`rounded-full px-5 py-3 text-base font-extrabold ${
              selfId === w.id ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>
      {selfId == null && data.workers.length > 0 && <p className="mt-6 text-[var(--dim)]">{t.pickYourName}</p>}
      {selfId != null && (
        <>
          <SectionTitle>{t.myJobsToday ?? ""}</SectionTitle>
          {todays.length === 0 && <p className="text-[var(--dim)]">{t.noJobsToday}</p>}
          <div className="grid gap-3 lg:grid-cols-2">
            {todays.map((a) => (
              <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker={false} onOpen={onOpen} />
            ))}
          </div>
          {upcoming.length > 0 && (
            <>
              <SectionTitle>{t.upcoming ?? ""}</SectionTitle>
              <div className="grid gap-3 lg:grid-cols-2">
                {upcoming.map((a) => (
                  <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker={false} onOpen={onOpen} />
                ))}
              </div>
            </>
          )}
          {earlier.length > 0 && (
            <>
              <SectionTitle>{t.earlier ?? ""}</SectionTitle>
              <div className="grid gap-3 opacity-80 lg:grid-cols-2">
                {earlier.map((a) => (
                  <AssignmentCard key={a.id} a={a} lang={lang} t={t} showWorker={false} onOpen={onOpen} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function NewAssignment({
  workers,
  booking,
  lang,
  t,
  rtl,
  onBack,
  onCreated,
}: {
  workers: Worker[];
  booking?: Booking;
  lang: Lang;
  t: Record<string, string>;
  rtl: boolean;
  onBack: () => void;
  onCreated: (id: number) => void;
}) {
  const invalidate = useInvalidate();
  const [customerName, setCustomerName] = useState(booking?.customerName ?? "");
  const [address, setAddress] = useState(booking?.address ?? "");
  const [doorCode, setDoorCode] = useState("");
  const [date, setDate] = useState(booking?.date ?? todayStr());
  const [startTime, setStartTime] = useState(booking?.startTime ?? "09:00");
  const [endTime, setEndTime] = useState("");
  const [workerId, setWorkerId] = useState<string>("");
  const [notes, setNotes] = useState(booking?.notes ?? "");
  const [error, setError] = useState("");
  const defaultRooms =
    booking?.serviceType === "office"
      ? ["office", "kitchen", "bathroom", "hall"]
      : booking?.serviceType === "room"
        ? ["bedroom", "bathroom"]
        : ["kitchen", "bathroom", "living", "bedroom", "hall"];
  const [selectedRooms, setSelectedRooms] = useState<Set<string>>(new Set(defaultRooms));
  const [selectedItems, setSelectedItems] = useState<Set<string>>(
    () => new Set(ROOMS.flatMap((r) => r.items.map((i) => `${r.key}:${i}`))),
  );
  const [customItems, setCustomItems] = useState<Array<{ roomKey: string; label: string }>>([]);
  const [customDraft, setCustomDraft] = useState<Record<string, string>>({});

  const create = useMutation({
    mutationFn: () => {
      const items: Array<{ roomKey: string; labelKey: string | null; customLabel: string | null }> = [];
      for (const room of ROOMS) {
        if (!selectedRooms.has(room.key)) continue;
        for (const item of room.items) {
          if (selectedItems.has(`${room.key}:${item}`)) {
            items.push({ roomKey: room.key, labelKey: item, customLabel: null });
          }
        }
        for (const c of customItems.filter((c) => c.roomKey === room.key)) {
          items.push({ roomKey: room.key, labelKey: null, customLabel: c.label });
        }
      }
      return api.createAssignment({
        customerName: customerName.trim(),
        address: address.trim(),
        doorCode: doorCode.trim(),
        date,
        startTime,
        endTime,
        workerId: workerId ? Number(workerId) : null,
        bookingId: booking?.id ?? null,
        notes: notes.trim(),
        items,
      });
    },
    onSuccess: (res) => {
      invalidate();
      onCreated(res.id);
    },
    onError: () => setError(t.saveError ?? ""),
  });

  const toggleRoom = (key: string) =>
    setSelectedRooms((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleItem = (key: string) =>
    setSelectedItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="pt-4">
      <button type="button" onClick={onBack} className="flex items-center gap-1 font-bold text-[var(--accent)]">
        {rtl ? <ArrowRight size={18} /> : <ArrowLeft size={18} />} {t.back}
      </button>
      <h1 className="mt-2 text-2xl font-extrabold">{booking ? t.assignToWorker : t.newAssignment}</h1>
      {booking && (
        <div className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <BookingSummary b={booking} lang={lang} t={t} />
          {booking.offerPriceSek != null && (
            <p className="mt-2 text-lg font-extrabold tabular-nums">{booking.offerPriceSek.toLocaleString(LOCALES[lang])} kr</p>
          )}
        </div>
      )}
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!customerName.trim() || !address.trim()) {
            setError(t.required ?? "");
            return;
          }
          setError("");
          create.mutate();
        }}
      >
        <div className="space-y-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div>
            <label className={labelCls} htmlFor="na-customer">{t.customer}</label>
            <input id="na-customer" {...FIELDS.createAssignment.customerName} className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="na-address">{t.address}</label>
            <input id="na-address" {...FIELDS.createAssignment.address} className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="na-door">{t.doorCode}</label>
              <input id="na-door" {...FIELDS.createAssignment.doorCode} className={inputCls} value={doorCode} onChange={(e) => setDoorCode(e.target.value)} inputMode="numeric" placeholder="4815" />
            </div>
            <div>
              <label className={labelCls} htmlFor="na-worker">{t.assignTo}</label>
              <select id="na-worker" className={inputCls} value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
                <option value="">{t.unassigned}</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="na-date">{t.date}</label>
              <input id="na-date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} type="date" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls} htmlFor="na-start">{t.startTime}</label>
                <input id="na-start" className={inputCls} value={startTime} onChange={(e) => setStartTime(e.target.value)} type="time" />
              </div>
              <div>
                <label className={labelCls} htmlFor="na-end">{t.endTime}</label>
                <input id="na-end" className={inputCls} value={endTime} onChange={(e) => setEndTime(e.target.value)} type="time" />
              </div>
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="na-notes">{t.notes}</label>
            <textarea id="na-notes" {...FIELDS.createAssignment.notes} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
        </div>

        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <h2 className="text-lg font-extrabold">{t.chooseRooms}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {ROOMS.map((room) => (
              <button
                key={room.key}
                type="button"
                aria-pressed={selectedRooms.has(room.key)}
                onClick={() => toggleRoom(room.key)}
                className={`rounded-full px-4 py-2.5 font-bold ${
                  selectedRooms.has(room.key)
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "border border-[var(--border)] text-[var(--dim)]"
                }`}
              >
                {room.label[lang]}
              </button>
            ))}
          </div>
          {ROOMS.filter((r) => selectedRooms.has(r.key)).map((room) => (
            <div key={room.key} className="mt-5">
              <h3 className="font-extrabold text-[var(--accent)]">{room.label[lang]}</h3>
              <div className="mt-2 space-y-1">
                {room.items.map((item) => {
                  const key = `${room.key}:${item}`;
                  const on = selectedItems.has(key);
                  return (
                    <label key={key} className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-[var(--surface-alt)]">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleItem(key)}
                        className="h-6 w-6 shrink-0 accent-[#0b5563]"
                        aria-label={ITEM_LABELS[item]?.[lang] ?? item}
                      />
                      <span className={on ? "font-medium" : "text-[var(--dim)] line-through"}>
                        {ITEM_LABELS[item]?.[lang] ?? item}
                      </span>
                    </label>
                  );
                })}
                {customItems
                  .filter((c) => c.roomKey === room.key)
                  .map((c, i) => (
                    <p key={`${c.label}-${i}`} className="flex items-center gap-3 px-2 py-2 font-medium">
                      <Check size={20} className="text-[var(--green)]" /> {c.label}
                    </p>
                  ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  className={inputCls}
                  value={customDraft[room.key] ?? ""}
                  onChange={(e) => setCustomDraft((d) => ({ ...d, [room.key]: e.target.value }))}
                  placeholder={t.customTask}
                  aria-label={`${t.customTask} — ${room.label[lang]}`}
                 
                />
                <button
                  type="button"
                  className="shrink-0 rounded-xl bg-[var(--surface-alt)] px-4 font-extrabold text-[var(--accent)]"
                  onClick={() => {
                    const label = (customDraft[room.key] ?? "").trim();
                    if (!label) return;
                    setCustomItems((prev) => [...prev, { roomKey: room.key, label }]);
                    setCustomDraft((d) => ({ ...d, [room.key]: "" }));
                  }}
                >
                  {t.add}
                </button>
              </div>
            </div>
          ))}
        </div>

        {error && <p role="alert" className="font-semibold text-[var(--coral)]">{error}</p>}
        <button
          type="submit"
          disabled={create.isPending}
          className="w-full rounded-2xl bg-[var(--accent)] py-4 text-lg font-extrabold text-[var(--on-accent)] disabled:opacity-50"
        >
          {t.createAndSend}
        </button>
      </form>
    </div>
  );
}

async function resizePhoto(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) throw new Error("no canvas");
    ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    return { dataBase64: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg" };
  } catch {
    const res = await fileToBase64(file);
    return { dataBase64: res.dataBase64, mimeType: res.mimeType };
  }
}

function JobView({
  id,
  role,
  lang,
  t,
  rtl,
  selfName,
  onBack,
}: {
  id: number;
  role: Role;
  lang: Lang;
  t: Record<string, string>;
  rtl: boolean;
  selfName: string;
  onBack: () => void;
}) {
  const invalidate = useInvalidate();
  const job = useQuery({ queryKey: ["job", id], queryFn: () => api.getAssignment({ id }) });
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const onErr = () => setError(t.saveError ?? "");
  const checkIn = useMutation({ mutationFn: () => api.checkIn({ id }), onSuccess: invalidate, onError: onErr });
  const checkOut = useMutation({
    mutationFn: () => api.checkOut({ id }),
    onSuccess: invalidate,
    onError: onErr,
  });
  const reopen = useMutation({ mutationFn: () => api.reopenAssignment({ id }), onSuccess: invalidate, onError: onErr });
  const toggle = useMutation({
    mutationFn: (args: { itemId: number; done: boolean }) => api.toggleItem(args),
    onSuccess: invalidate,
    onError: onErr,
  });
  const sendMsg = useMutation({
    mutationFn: () =>
      api.sendMessage({
        assignmentId: id,
        sender: role === "worker" ? "worker" : "employer",
        senderName: role === "worker" ? selfName : (t.employerName ?? ""),
        body: message.trim(),
      }),
    onSuccess: () => {
      setMessage("");
      invalidate();
    },
    onError: onErr,
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const photo = await resizePhoto(file);
      return api.addPhoto({ assignmentId: id, dataBase64: photo.dataBase64, mimeType: photo.mimeType, caption: "" });
    },
    onSuccess: invalidate,
    onError: onErr,
  });
  const delPhoto = useMutation({ mutationFn: (photoId: number) => api.deletePhoto({ id: photoId }), onSuccess: invalidate, onError: onErr });
  const delJob = useMutation({
    mutationFn: () => api.deleteAssignment({ id }),
    onSuccess: () => {
      invalidate();
      onBack();
    },
    onError: onErr,
  });

  if (job.isPending) return <p className="py-16 text-center text-[var(--dim)]">{t.loading}</p>;
  if (job.error || !job.data?.assignment) {
    return (
      <div className="py-16 text-center">
        <p className="text-[var(--coral)]">{t.loadError}</p>
        <button type="button" onClick={onBack} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)]">
          {t.back}
        </button>
      </div>
    );
  }
  const data: JobDetail = job.data;
  const a = data.assignment;
  if (!a) return null;
  const dur = durationLabel(a, t);
  const itemsLeft = a.itemsTotal - a.itemsDone;
  const canWork = role === "worker";
  const rooms: string[] = [];
  for (const item of data.items) if (!rooms.includes(item.roomKey)) rooms.push(item.roomKey);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) upload.mutate(file);
    e.target.value = "";
  };

  return (
    <div className="pt-4">
      <button type="button" onClick={onBack} className="flex items-center gap-1 font-bold text-[var(--accent)]">
        {rtl ? <ArrowRight size={18} /> : <ArrowLeft size={18} />} {t.back}
      </button>

      <div className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-extrabold">{a.customerName}</h1>
          <StatusChip status={a.status} t={t} />
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-base font-semibold">
          <MapPin size={18} className="shrink-0 text-[var(--accent)]" /> {a.address}
        </p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
          {fmtDate(a.date, lang)} · {a.startTime}
          {a.endTime ? `–${a.endTime}` : ""}
          {a.workerName ? ` · ${a.workerName}` : ` · ${t.unassigned}`}
        </p>
        {a.doorCode && (
          <button
            type="button"
            aria-label={`${t.doorCode}: ${a.doorCode}. ${t.tapToCopy}`}
            onClick={() => {
              navigator.clipboard?.writeText(a.doorCode).catch(() => undefined);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="mt-4 flex w-full items-center justify-between rounded-2xl bg-[var(--amber-bg)] px-4 py-3"
          >
            <span className="flex items-center gap-2 font-extrabold text-[var(--amber)]">
              <KeyRound size={22} /> {t.doorCode}
            </span>
            <span className="text-4xl font-extrabold tracking-[0.2em] tabular-nums" dir="ltr">
              {a.doorCode}
            </span>
            <span className="text-xs font-bold text-[var(--amber)]">{copied ? t.copied : t.tapToCopy}</span>
          </button>
        )}
        {a.notes && (
          <div className="mt-4 rounded-xl bg-[var(--surface-alt)] p-3.5">
            <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--dim)]">{t.notes}</p>
            <p className="mt-1 whitespace-pre-wrap">{a.notes}</p>
          </div>
        )}
        {(a.checkedInAt || a.checkedOutAt) && (
          <p className="mt-3 flex flex-wrap gap-x-4 text-sm font-semibold tabular-nums text-[var(--dim)]">
            {a.checkedInAt && <span>{t.checkedInAt} {fmtClock(a.checkedInAt, lang)}</span>}
            {a.checkedOutAt && <span>{t.checkedOutAt} {fmtClock(a.checkedOutAt, lang)}</span>}
            {dur && <span>{t.duration}: {dur}</span>}
          </p>
        )}
        <div className="mt-3">
          <ProgressBar done={a.itemsDone} total={a.itemsTotal} />
        </div>

        {canWork && a.status === "scheduled" && (
          <button
            type="button"
            disabled={checkIn.isPending}
            onClick={() => checkIn.mutate()}
            className="mt-4 w-full rounded-2xl bg-[var(--green)] py-4 text-xl font-extrabold text-white shadow-sm disabled:opacity-50"
          >
            {t.checkIn}
          </button>
        )}
        {canWork && a.status === "checked_in" && itemsLeft > 0 && (
          <p className="mt-4 rounded-2xl bg-[var(--amber-bg)] p-4 text-center font-extrabold text-[var(--amber)]">
            {t.itemsLeft} ({itemsLeft}) — {t.checklist} {a.itemsDone}/{a.itemsTotal}
          </p>
        )}
        {canWork && a.status === "checked_in" && itemsLeft === 0 && (
          <button
            type="button"
            disabled={checkOut.isPending}
            onClick={() => checkOut.mutate()}
            className="mt-4 w-full rounded-2xl bg-[var(--accent)] py-4 text-xl font-extrabold text-[var(--on-accent)] shadow-sm disabled:opacity-50"
          >
            {t.checkOut}
          </button>
        )}
        {a.status === "done" && (
          <p className="mt-4 flex items-center gap-2 rounded-2xl bg-[var(--green-bg)] p-4 font-extrabold text-[var(--green)]">
            <CheckCircle2 size={24} /> {itemsLeft === 0 ? t.allDone : t.done}
          </p>
        )}
        {role === "employer" && a.status === "done" && (
          <button type="button" onClick={() => reopen.mutate()} className="mt-3 px-1 font-bold text-[var(--accent)]">
            {t.reopen}
          </button>
        )}
      </div>

      {error && <p role="alert" className="mt-3 font-semibold text-[var(--coral)]">{error}</p>}

      <SectionTitle>{`${t.checklist} (${a.itemsDone}/${a.itemsTotal})`}</SectionTitle>
      {canWork && a.status === "scheduled" && (
        <p className="mb-3 rounded-xl bg-[var(--amber-bg)] p-3 font-semibold text-[var(--amber)]">{t.checkInFirst}</p>
      )}
      <div className="space-y-4">
        {rooms.map((roomKey) => (
          <div key={roomKey} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <h3 className="text-lg font-extrabold text-[var(--accent)]">{roomLabel(roomKey, lang)}</h3>
            <div className="mt-2 divide-y divide-[var(--border)]">
              {data.items
                .filter((item) => item.roomKey === roomKey)
                .map((item) => {
                  const label = itemLabel(item.labelKey, item.customLabel, lang);
                  const editable = canWork && a.status === "checked_in";
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!editable || toggle.isPending}
                      aria-pressed={item.done}
                      aria-label={label}
                      onClick={() => toggle.mutate({ itemId: item.id, done: !item.done })}
                      className="flex w-full items-center gap-3 py-3 text-start disabled:opacity-90"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 ${
                          item.done
                            ? "border-[var(--green)] bg-[var(--green)] text-white"
                            : "border-[var(--border)] bg-[var(--surface)] text-transparent"
                        }`}
                      >
                        <Check size={22} strokeWidth={3.5} />
                      </span>
                      <span className={`text-base ${item.done ? "font-medium text-[var(--dim)] line-through" : "font-semibold"}`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </div>

      <SectionTitle>{t.photos ?? ""}</SectionTitle>
      {data.photos.length === 0 && <p className="text-[var(--dim)]">{t.noPhotos}</p>}
      {data.photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {data.photos.map((photo) => (
            <figure key={photo.id} className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
              <img src={photo.url} alt={photo.caption || t.photos} className="aspect-square w-full object-cover" />
              {role !== "customer" && (
                <button
                  type="button"
                  aria-label={t.deletePhoto}
                  onClick={() => delPhoto.mutate(photo.id)}
                  className="absolute end-2 top-2 rounded-full bg-black/55 p-2 text-white"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </figure>
          ))}
        </div>
      )}
      {canWork && (
        <>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} aria-label={t.addPhoto} />
          <button
            type="button"
            disabled={upload.isPending}
            onClick={() => fileRef.current?.click()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--surface-alt)] py-3.5 font-extrabold text-[var(--accent)] disabled:opacity-50"
          >
            <Camera size={22} /> {upload.isPending ? t.uploading : t.addPhoto}
          </button>
        </>
      )}

      <SectionTitle>{t.messages ?? ""}</SectionTitle>
      <div className="space-y-2.5">
        {data.messages.length === 0 && <p className="text-[var(--dim)]">{t.noMessages}</p>}
        {data.messages.map((m) => {
          const mine = (role === "worker" && m.sender === "worker") || (role !== "worker" && m.sender === "employer");
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                  mine ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <p className={`text-xs font-bold ${mine ? "opacity-80" : "text-[var(--dim)]"}`}>
                  {m.senderName || (m.sender === "worker" ? t.worker : t.employerName)} · {fmtClock(m.createdAt, lang)}
                </p>
                <p className="whitespace-pre-wrap">{m.body}</p>
              </div>
            </div>
          );
        })}
      </div>
      {role !== "customer" && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (message.trim()) sendMsg.mutate();
          }}
        >
          <input
            className={inputCls}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            {...FIELDS.sendMessage.body} placeholder={t.writeMessage}
            aria-label={t.writeMessage}
           
          />
          <button
            type="submit"
            disabled={sendMsg.isPending || !message.trim()}
            aria-label={t.send}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 font-extrabold text-[var(--on-accent)] disabled:opacity-50"
          >
            <Send size={18} className={rtl ? "-scale-x-100" : ""} /> {t.send}
          </button>
        </form>
      )}

      {role === "employer" && (
        <div className="mt-10 border-t border-[var(--border)] pt-4">
          {!confirmDelete ? (
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex items-center gap-1.5 font-bold text-[var(--coral)]">
              <Trash2 size={18} /> {t.deleteAssignment}
            </button>
          ) : (
            <div className="rounded-2xl bg-[var(--coral-bg)] p-4">
              <p className="font-extrabold text-[var(--coral)]">{t.deleteConfirm}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={delJob.isPending}
                  onClick={() => delJob.mutate()}
                  className="flex-1 rounded-2xl bg-[var(--coral)] py-3 font-extrabold text-white disabled:opacity-50"
                >
                  {t.yesDelete}
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="flex-1 rounded-2xl bg-[var(--surface)] py-3 font-extrabold text-[var(--dim)]">
                  {t.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
