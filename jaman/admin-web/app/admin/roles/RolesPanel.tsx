import {matchesList} from "../../../../../Shared/stays";
import { useEffect, useRef, useState } from "react";
import {
  ShieldCheck,
  Users,
  History,
  Plus,
  LockKeyhole,
  Copy,
  Pencil,
  Trash2,
  Check,
  Search,
  X,
  UserRoundCog,
  KeyRound,
  ChevronLeft,
} from "lucide-react";
import type { Props } from "../../../../../Web/ui";
import { fa } from "../../../../../Shared/stays";
import "./roles.css";

type Role = { id: string; name: string; permissions: string[]; members: string[] };
const operations = { create: "ساخت نقش", edit: "ویرایش نقش", members: "مدیریت اعضا", delete: "حذف نقش" };
type Op = keyof typeof operations;
type Log = {
  revision: number;
  actorId: string;
  operation: Op;
  reason: string;
  name: string;
  atUtc: string;
  changes: string;
};
type Directory = {
  revision: number;
  roles: Role[];
  permissions: Record<string, string>;
  requires: Record<string, string>;
  canManage: boolean;
  admins: { id: string; protected: boolean; effective: string[] }[];
  history: Log[];
};
type Context = Pick<Props, "data" | "read" | "run">;
type Edit = { op: Op; role?: Role };
const tabs = ["نقش‌ها", "دسترسی مدیران", "تاریخچه تغییرات"];
const root = "super-admin";
const kind = (id: string) => (id === root ? "محافظت‌شده" : id.startsWith("custom-") ? "اختصاصی" : "پایه");
const labelTime = (v: string) =>
  new Date(v.endsWith("Z") ? v : v + "Z").toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function RolesPanel({ data, read, run }: Context) {
  const [state, set] = useState<Directory>();
  const [attempt, load] = useState(0);
  const [error, fail] = useState("");
  const manager = new URLSearchParams(location.search).get("manager") || "";
  const [tab, go] = useState(manager ? 1 : 0);
  const [query, search] = useState(manager);
  const [id, pick] = useState("security");
  const [edit, open] = useState<Edit>();
  const [notice, announce] = useState("");
  useEffect(() => {
    let live = true;
    fail("");
    read<Directory>("admin/roles")
      .then((d) => {
        if (live) set(d);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [data, attempt]);
  if (error)
    return (
      <section className="panel" role="alert">
        {error} <button onClick={() => load((i) => i + 1)}>تلاش مجدد</button>
      </section>
    );
  if (!state) return <p role="status">دریافت نقش‌ها…</p>;
  const { roles, permissions, admins, history, canManage } = state;
  const person = (value: string) => data.people.find((p) => p.id === value)?.name || value;
  const match = (s: string) => matchesList(query,s);
  const list = roles.filter((r) =>
    match([r.name, r.id, ...r.permissions.map((k) => permissions[k])].join(" ")),
  );
  const current = list.find((r) => r.id === id) || list.find((r) => r.name === query.trim()) || list[0];
  const members = admins.filter((a) => match(person(a.id) + " " + a.id));
  const logs = history.filter((h) => match([h.name, person(h.actorId), h.reason].join(" ")));
  const custom = current?.id.startsWith("custom-");
  function change(tab: number) {
    go(tab);
    search("");
  }
  return (
    <div className="rbac stack">
      <div className="rb-toolbar">
        <nav aria-label="مدیریت دسترسی">
          {tabs.map((label, i) => {
            const Icon = [ShieldCheck, Users, History][i];
            return (
              <button key={i} aria-pressed={tab === i} onClick={() => change(i)}>
                <Icon />
                {label}
                <b>{fa([roles.length, admins.length, history.length][i])}</b>
              </button>
            );
          })}
        </nav>
        {canManage ? (
          <button className="primary rb-create" onClick={() => open({ op: "create" })}>
            <Plus />
            نقش جدید
          </button>
        ) : (
          <small>فقط مشاهده</small>
        )}
      </div>
      {notice && (
        <div role="status" className="rb-note">
          {notice}
        </div>
      )}
      <div className="rb-layout">
        <section className={"panel rb-list " + (tab ? "wide" : "")}>
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="جست‌وجو"
              placeholder={["جست‌وجوی نقش یا مجوز", "نام یا شناسه مدیر", "نام نقش، مدیر یا دلیل"][tab]}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {tab === 0 &&
            list.map((r) => (
              <button
                key={r.id}
                className="rb-role"
                aria-pressed={current.id === r.id}
                onClick={() => pick(r.id)}
              >
                {r.id === root ? <LockKeyhole /> : <ShieldCheck />}
                <span>
                  {r.name}
                  <small>
                    {fa(r.permissions.length)} مجوز · {fa(r.members.length)} عضو
                  </small>
                </span>
                <ChevronLeft />
              </button>
            ))}
          {tab === 1 && (
            <>
              <p>
                مجوزهای مؤثر هر مدیر از مجموع نقش‌ها و محدودیت‌های سرور به دست می‌آیند. وضعیت حساب جداگانه
                بررسی می‌شود.
              </p>
              {members.map((a) => {
                const assigned = roles.filter((r) => r.members.includes(a.id));
                return (
                  <details key={a.id} open={manager === a.id || undefined}>
                    <summary>
                      <strong>{person(a.id)}</strong> <bdi>{a.id}</bdi> · {fa(a.effective.length)} مجوز
                    </summary>
                    <p>{assigned.map((r) => r.name).join("، ") || "بدون نقش مدیریتی"}</p>
                    <div className="rb-grid">
                      {Object.entries(permissions).map(([k, label]) => (
                        <div key={k} className={a.effective.includes(k) ? "yes" : "no"}>
                          {a.effective.includes(k) ? <Check /> : <X />}
                          {label}
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })}
            </>
          )}
          {tab === 2 && (
            <>
              <p>۵۰ تغییر آخر به وقت تهران</p>
              {logs.map((h) => {
                const record = JSON.parse(h.changes) as { before: Snapshot | null; after: Snapshot | null };
                return (
                  <details key={h.revision}>
                    <summary>
                      {operations[h.operation]} · {h.name} · {person(h.actorId)}{" "}
                      <small>{labelTime(h.atUtc)}</small>
                    </summary>
                    <p>{h.reason}</p>
                    {[record.before, record.after].map(
                      (s, i) =>
                        s && (
                          <div key={i} className="rb-note">
                            <b>
                              {i ? "بعد" : "قبل"} · {s.Name}
                            </b>
                            <p>{s.Permissions.map((k) => permissions[k] || k).join("، ")}</p>اعضا ·{" "}
                            {s.Members.map(person).join("، ") || "بدون عضو"}
                          </div>
                        ),
                    )}
                  </details>
                );
              })}
            </>
          )}
          {![list, members, logs][tab].length && <p>موردی پیدا نشد.</p>}
        </section>
        {tab === 0 && current && (
          <section className="panel rb-info">
            <div className="rb-title">
              <h2>{current.name}</h2>
              <small>{kind(current.id)}</small>
            </div>
            <div className="rb-people">
              <Users />
              {current.members.length ? current.members.map(person).join("، ") : "بدون عضو"}
              {canManage && current.id !== root && (
                <button className="link rb-members" onClick={() => open({ role: current, op: "members" })}>
                  <UserRoundCog />
                  مدیریت اعضا
                </button>
              )}
            </div>
            <h3>
              <KeyRound />
              مجوزهای نقش{" "}
              <small>
                {fa(current.permissions.length)} از {fa(Object.keys(permissions).length)}
              </small>
            </h3>
            <div className="rb-grid">
              {Object.entries(permissions).map(([k, label]) => {
                const yes = current.permissions.includes(k);
                return (
                  <div key={k} className={yes ? "yes" : "no"}>
                    {yes ? <Check /> : <X />}
                    {label}
                  </div>
                );
              })}
            </div>
            {current.id === root ? (
              <p>تعیین مدیرکل فقط در تنظیمات سرور امکان‌پذیر است.</p>
            ) : (
              <p>مجوزهای تغییر وضعیت حساب و میزبانی به تأیید جداگانه در تنظیمات سرور نیاز دارند.</p>
            )}
            {canManage && (
              <div className="rb-actions">
                {custom && (
                  <button className="primary rb-edit" onClick={() => open({ role: current, op: "edit" })}>
                    <Pencil />
                    ویرایش نقش
                  </button>
                )}
                <button className="rb-copy" onClick={() => open({ role: current, op: "create" })}>
                  <Copy />
                  کپی نقش
                </button>
                {custom && (
                  <button
                    className="rb-delete"
                    disabled={!!current.members.length}
                    onClick={() => open({ role: current, op: "delete" })}
                  >
                    <Trash2 />
                    حذف نقش
                  </button>
                )}
                {custom && !!current.members.length && <small>برای حذف، ابتدا همه اعضا را بردارید.</small>}
              </div>
            )}
          </section>
        )}
      </div>
      {edit && (
        <Editor
          {...edit}
          directory={state}
          run={run}
          person={person}
          close={(name) => {
            open(undefined);
            if (name) {
              change(0);
              announce(operations[edit.op] + " با موفقیت ثبت شد.");
              load((i) => i + 1);
              pick(edit.op === "create" ? "" : edit.role?.id || "");
              if (edit.op === "create") search(name);
            }
          }}
        />
      )}
    </div>
  );
}
type Snapshot = { Name: string; Members: string[]; Permissions: string[] };
function Editor({
  op,
  role,
  directory,
  run,
  person,
  close,
}: Edit & {
  directory: Directory;
  run: Props["run"];
  person: (id: string) => string;
  close: (name?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, rename] = useState(role ? (op === "create" ? "کپی " + role.name : role.name) : "");
  const [keys, grant] = useState(role?.permissions.filter((p) => p !== "roles.manage") || []);
  const [memberQuery, findMember] = useState("");
  const [members, assign] = useState(role?.members || []);
  const [reason, write] = useState("");
  const [busy, wait] = useState(false);
  const [confirmed, confirm] = useState(false);
  const [error, fail] = useState("");
  const { requires, permissions } = directory;
  const editing = op === "create" || op === "edit";
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  const changed =
    op === "delete" ||
    op === "create" ||
    (op === "members"
      ? !same(members, role!.members)
      : name.trim() !== role!.name || !same(keys, role!.permissions));
  const valid =
    confirmed &&
    changed &&
    reason.trim().length >= 5 &&
    (!editing || (name.trim().length >= 2 && keys.length > 0));
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="rb-editor"
      ref={ref}
      aria-labelledby="role-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="rb-title">
        <h2 id="role-title">
          {operations[op]} {op !== "create" && "· " + role?.name}
        </h2>
        <button aria-label="بستن" disabled={busy} onClick={() => close()}>
          <X />
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || busy) return;
          fail("");
          wait(true);
          const ok = await run(
            "admin/roles",
            {
              operation: op,
              revision: directory.revision,
              id: op === "create" ? undefined : role?.id,
              reason: reason.trim(),
              ...(editing ? { permissions: keys, name: name.trim() } : op === "members" ? { members } : {}),
            },
            "PUT",
            undefined,
            fail,
          );
          wait(false);
          if (ok) close(name.trim());
        }}
      >
        <fieldset disabled={busy} onChange={() => confirm(false)}>
          {editing && (
            <>
              <label>
                نام نقش
                <input
                  name="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <h3>مجوزها · {fa(keys.length)} انتخاب شده</h3>
              <div className="rb-grid">
                {Object.entries(permissions)
                  .filter(([k]) => k !== "roles.manage")
                  .map(([key, label]) => (
                    <label key={key} className={keys.includes(key) ? "yes" : ""}>
                      <input
                        type="checkbox"
                        value={key}
                        checked={keys.includes(key)}
                        onChange={(e) => {
                          grant(
                            e.target.checked
                              ? Array.from(
                                  new Set([...keys, key, ...(requires[key] ? [requires[key]] : [])]),
                                )
                              : keys.filter((k) => k !== key && requires[k] !== key),
                          );
                        }}
                      />
                      {label}
                    </label>
                  ))}
              </div>
              <small>مجوزهای پیش‌نیاز خودکار انتخاب می‌شوند. تغییر نقش‌ها فقط در اختیار مدیرکل است.</small>
            </>
          )}
          {op === "members" && (
            <>
              <p>مدیران عضو را انتخاب کنید. برداشتن علامت، عضویت را لغو می‌کند.</p>
              <input
                type="search"
                aria-label="جست‌وجوی مدیر"
                placeholder="نام یا شناسه مدیر"
                value={memberQuery}
                onChange={(e) => findMember(e.target.value)}
              />
              <div className="rb-grid rb-members-list">
                {directory.admins
                  .filter((a) =>
                    matchesList(memberQuery,person(a.id),a.id),
                  )
                  .map((a) => (
                    <label key={a.id}>
                      <input
                        type="checkbox"
                        value={a.id}
                        disabled={a.protected}
                        checked={members.includes(a.id)}
                        onChange={(e) =>
                          assign(e.target.checked ? [...members, a.id] : members.filter((m) => m !== a.id))
                        }
                      />
                      {person(a.id)} <bdi>{a.id}</bdi>
                      {a.protected && <LockKeyhole />}
                    </label>
                  ))}
              </div>
            </>
          )}
          <p className="rb-note">
            {op === "create"
              ? "نقش جدید بدون عضو ساخته می‌شود."
              : op === "delete"
                ? "این نقش حذف می‌شود و سابقهٔ تغییرات باقی می‌ماند."
                : op === "edit"
                  ? "تغییر روی " + fa(members.length) + " عضو اعمال می‌شود."
                  : "دسترسی اعضا از درخواست بعدی تغییر می‌کند. مجوزهای نقش‌های دیگر حفظ می‌شوند."}
          </p>
          <label>
            دلیل تغییر
            <textarea
              name="reason"
              required
              maxLength={500}
              rows={2}
              placeholder="حداقل ۵ نویسه، بدون اطلاعات حساس"
              value={reason}
              onChange={(e) => write(e.target.value)}
            />
          </label>
        </fieldset>
        <label className="rb-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(e) => confirm(e.target.checked)}
          />
          تغییرات را بررسی و تأیید می‌کنم.
        </label>
        {error && (
          <p role="alert">
            {error}{" "}
            {error.includes("چندمرحله") && (
              <button
                type="button"
                className="link"
                onClick={async () => {
                  try {
                    await (await import("../../../../../Web/identity")).beginLogin("/admin/roles");
                  } catch {
                    fail("اتصال به سرویس ورود ممکن نیست.");
                  }
                }}
              >
                ورود دوباره
              </button>
            )}
          </p>
        )}
        <div className="rb-actions">
          <button
            type="submit"
            className={op === "delete" ? "danger" : "primary"}
            disabled={!valid || busy}
          >
            {busy ? "در حال ثبت…" : "ثبت تغییرات"}
          </button>
          <button type="button" disabled={busy} onClick={() => close()}>
            انصراف
          </button>
        </div>
      </form>
    </dialog>
  );
}
