"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { deleteSelected, inviteUser } from "./actions";
import type { listUsers } from "@/lib/data/user-management";

const BASE = "/manage-56buzzinbeats-qr-master-admin-page/users";

const PAGE_SIZE = 100;

function subscriptionCountdown(expiresAt: string | null) {
  if (!expiresAt) return { label: "—", className: "text-slate-300" };
  const now = Date.now();
  const expires = new Date(expiresAt).getTime();
  const hoursLeft = Math.round((expires - now) / (1000 * 60 * 60));
  const daysLeft = Math.round((expires - now) / (1000 * 60 * 60 * 24));

  if (hoursLeft <= 0) return { label: "Expired", className: "font-black text-red-500" };
  if (hoursLeft <= 24) return { label: `${hoursLeft}h left`, className: "font-black text-red-500" };
  if (daysLeft <= 3) return { label: `${daysLeft}d left`, className: "font-bold text-orange-500" };
  if (daysLeft <= 7) return { label: `${daysLeft} days left`, className: "font-bold text-yellow-600" };
  return { label: `${daysLeft} days left`, className: "font-semibold text-green-600" };
}

function daysUntilDeletion(scheduledAt: string) {
  return Math.max(0, Math.ceil((new Date(scheduledAt).getTime() - Date.now()) / 86400000));
}

type UserRow = Awaited<ReturnType<typeof listUsers>>[number] & { plan: string };
type SortKey = "joined" | "pages" | "plan" | "expires";

export default function UserTable({ users, ownerId }: { users: UserRow[]; ownerId: string }) {
  const [admins, setAdmins] = useState(false);
  const adminCount = users.filter(user => user.admin).length;
  return (
    <div>
      <h1 className="mb-5 text-2xl font-bold">User management</h1>
      <nav aria-label="Account categories" className="mb-5 flex gap-5 border-b border-slate-200">
        {[false, true].map(isAdmin => (
          <button key={String(isAdmin)} aria-pressed={admins === isAdmin}
            onClick={() => setAdmins(isAdmin)}
            className={`border-b-2 px-3 py-3 text-sm font-bold ${admins === isAdmin
              ? "border-primary text-primary" : "border-transparent text-slate-500 hover:text-slate-900"}`}>
            {isAdmin ? "Admins" : "Users"} ({isAdmin ? adminCount : users.length - adminCount})
          </button>
        ))}
      </nav>
      <AccountList key={String(admins)} users={users.filter(user => user.admin === admins)}
        admins={admins} ownerId={ownerId} />
    </div>
  );
}

function AccountList({ users, admins, ownerId }: { users: UserRow[]; admins: boolean; ownerId: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>("joined");
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<"add" | "delete" | null>(null);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const eligible = users.filter(user => !user.protected);
  const chosen = eligible.filter(user => selected.includes(user.id));
  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const ordered = [...users].sort((a, b) => {
    let diff: number;
    if (sort === "plan") diff = a.plan.localeCompare(b.plan);
    else if (sort === "expires") {
      if (!a.expires || !b.expires) return Number(!!b.expires) - Number(!!a.expires);
      diff = Date.parse(a.expires) - Date.parse(b.expires);
    } else diff = a[sort] - b[sort];
    return (ascending ? diff : -diff) || Number(b.id) - Number(a.id);
  });
  const visible = ordered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  function column(key: SortKey, label: string) {
    return <th className="whitespace-nowrap px-4 py-3" aria-sort={sort === key ? ascending ? "ascending" : "descending" : "none"}>
      <button className="font-bold hover:text-primary" onClick={() => {
        setAscending(sort === key ? !ascending : key === "plan" || key === "expires");
        setSort(key);
        setPage(1);
      }}>{label} {sort === key ? ascending ? "↑" : "↓" : "↕"}</button>
    </th>;
  }

  function submit(form: FormData) {
    const deleting = mode === "delete";
    const ids = chosen.map(user => user.id);
    setMessage("");
    start(async () => {
      try {
        const error = deleting ? await deleteSelected(ids, String(form.get("confirm"))) : await inviteUser(form);
        if (error) { setMessage(error); return; }
        setMessage(deleting ? `Deleted ${ids.length} accounts.` : "User added and invitation sent.");
        setSelected([]);
        setMode(null);
        setPage(1);
      } catch {
        setMessage("Could not confirm the result. Refresh the list before retrying.");
      }
    });
  }

  return (
    <div>
      {!admins && <>
      <div className="mb-5 flex flex-wrap items-center justify-end gap-3">

        <button className="rounded-xl bg-primary px-4 py-2 font-semibold text-white" disabled={pending}
          onClick={() => { setMessage(""); setMode("add"); }}>Add user</button>
        <button disabled={pending || !chosen.length} className="rounded-xl bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-40"
          onClick={() => { setMessage(""); setMode("delete"); }}>Delete selected ({chosen.length})</button>
      </div>
      {message && <p role="status" className="mb-3 rounded-xl bg-white p-3">{message}</p>}
      {mode && <form key={mode} onSubmit={event => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}
        className="mb-5 space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
        {mode === "add" ? <>
          <h2 className="font-bold">Add user by email invitation</h2>
          <div className="flex flex-wrap gap-3">
            <input name="name" required maxLength={255} placeholder="Full name" aria-label="Full name" className="rounded-lg border p-2" />
            <input name="email" required type="email" placeholder="Email address" aria-label="Email address" className="rounded-lg border p-2" />
            <select name="phone_code" aria-label="Country code" className="rounded-lg border p-2">
              {["+91","+1","+44","+971","+61","+65"].map(code => <option key={code}>{code}</option>)}
            </select>
            <input name="phone" required type="tel" pattern="[0-9]{7,12}" placeholder="Phone (7–12 digits)" aria-label="Phone" className="rounded-lg border p-2" />
          </div>
        </> : <>
          <h2 className="font-bold text-red-700">Permanently delete {chosen.length} accounts?</h2>
          <p>This removes their sign-in accounts, profiles, pages, payment history and other linked records across all selected pages.</p>
          <ul className="max-h-40 overflow-auto">{chosen.map(user => <li key={user.id}>{user.email} · {user.pages} pages · {user.plan}</li>)}</ul>
          <label>Type DELETE to confirm <input name="confirm" pattern="DELETE" required autoComplete="off" className="rounded-lg border p-2" /></label>
        </>}
        <div className="flex gap-3">
          <button disabled={pending || (mode === "delete" && !chosen.length)} className="rounded-lg bg-slate-900 px-4 py-2 text-white">{pending ? "Saving…" : mode === "add" ? "Send invitation" : "Delete permanently"}</button>
          <button type="button" disabled={pending} onClick={() => setMode(null)}>Cancel</button>
        </div>
      </form>}
      <label className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" disabled={!eligible.length || pending || !!mode}
          ref={node => { if (node) node.indeterminate = chosen.length > 0 && chosen.length < eligible.length; }}
          checked={!!eligible.length && chosen.length === eligible.length}
          onChange={event => setSelected(event.target.checked ? eligible.map(user => user.id) : [])} />
        Select all {eligible.length} eligible users across all pages
      </label>
      </>}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                {!admins && <th className="px-4 py-3">Select</th>}
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                {column("joined", "Join Date")}
                {admins ? <th className="px-4 py-3">Role</th> : <>
                {column("pages", "Pages")}
                <th className="px-4 py-3 text-center">Messages</th>
                {column("plan", "Plan")}
                {column("expires", "Subscription")}
                </>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((u) => {
                const countdown = subscriptionCountdown(u.expires ?? null);
                const pagesCount = u.pages;
                const ticketsCount = u.tickets;
                return (
                  <tr key={u.id} className={u.scheduled ? "bg-red-50/40" : ""}>
                    {!admins && <td className="px-4 py-3">
                      {u.protected ? <span className="text-xs text-slate-500">Protected</span> :
                        <input type="checkbox" aria-label={`Select ${u.email}`} checked={selected.includes(u.id)}
                          disabled={pending || !!mode} onChange={e => setSelected(e.target.checked ?
                            [...selected, u.id] : selected.filter(id => id !== u.id))} />}
                    </td>}
                    <td className="px-4 py-3 text-slate-500">#{u.id}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      <div className="flex items-center gap-2">
                        <span>{u.name}</span>
                        {u.scheduled && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black text-red-600 uppercase">
                            Del. in {daysUntilDeletion(u.scheduled)}d
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{u.email}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(u.joined).toLocaleDateString()}</td>
                    {admins ? (
                      <td className="px-4 py-3">
                        <span className="rounded bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-800">
                          {u.id === ownerId ? "Owner" : "Admin"}
                        </span>
                      </td>
                    ) : <>
                    <td className="px-4 py-3 text-center">
                      <span className="rounded bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">{pagesCount}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {ticketsCount > 0 ? (
                        <Link
                          href={`${BASE}/${u.id}/tickets`}
                          className="inline-flex items-center justify-center rounded bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-700 hover:bg-orange-200"
                        >
                          {ticketsCount}
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.plan !== "No Plan" ? (                        <span className="rounded bg-orange-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-orange-700">{u.plan}</span>
                      ) : (
                        <span className="rounded bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-500">No Plan</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${countdown.className}`}>{countdown.label}</span>
                    </td>
                    </>}
                    <td className="px-4 py-3 text-right">
                      <Link href={`${BASE}/${u.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                        <span className="material-symbols-outlined text-base">open_in_new</span>
                        Details
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 p-4 text-sm text-slate-500">
            <span>Page {current} of {totalPages}</span>
            <div className="flex gap-3">
              <button disabled={current <= 1} onClick={() => setPage(current - 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button>
              <button disabled={current >= totalPages} onClick={() => setPage(current + 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
