"use client";
import Link from "next/link";
import BrandCategory from "./BrandCategory";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { FiGlobe } from "react-icons/fi";
import { paymentReceipt, saveDomain, updateBrand } from "./actions";
export function Modal({
  trigger,
  pagesTarget,
  title,
  children,
  style,
  subtitle,
}: {
  trigger?: ReactNode;
  pagesTarget?: string;
  title: string;
  children: ReactNode;
  style?: string;
  subtitle?: string;
}) {
  const domain = title === "Get New Domain" || title === "Renew Domain";
  const [opened, open] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className={style || "text-left font-semibold"}
        onClick={() => {
          open(true);
          ref.current?.showModal();
        }}
      >
        {trigger ?? title}
      </button>
      {pagesTarget && (
        <button type="button" className="order-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-orange-200 px-3 font-bold text-orange-800 hover:bg-orange-50"
          onClick={() => {
            open(true);
            ref.current?.showModal();
            requestAnimationFrame(() => {
              const panel = document.getElementById(pagesTarget);
              if (!(panel instanceof HTMLDetailsElement) || !ref.current?.open) return;
              panel.open = true;
              panel.scrollIntoView({block:"start"});
              panel.querySelector("summary")?.focus({preventScroll:true});
            });
          }}>
          <span aria-hidden="true" className="material-symbols-outlined">link</span>Connect Pages
        </button>
      )}
      <dialog
        aria-label={title}
        onClose={() => {
          if (title === "Create Brand") open(false);
        }}
        ref={ref}
        className={
          domain
            ? "m-auto max-h-[94dvh] w-[min(95vw,54rem)] overflow-y-auto rounded-3xl bg-white text-left text-sm font-normal text-slate-950 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm [color-scheme:light]"
            : "m-auto max-h-[90dvh] w-[min(94vw,40rem)] rounded-2xl bg-white p-5 text-left text-sm font-normal text-slate-900 shadow-xl backdrop:bg-slate-950/40 dark:bg-slate-900 dark:text-white"
        }
      >
        {domain ? (
          <header className="relative flex items-center gap-3 bg-linear-to-r from-white via-orange-50 to-orange-100 p-4 pr-14 sm:p-7 sm:pr-16">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-to-b from-primary-warm to-primary-dark text-white shadow-md sm:size-16">
              <FiGlobe size={28} />
            </span>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight sm:text-3xl">
                {title}
              </h2>
            </div>
            <button
              aria-label="Close"
              className="absolute top-3 right-3 size-9 rounded-full bg-white text-xl shadow hover:bg-orange-50"
              onClick={() => ref.current?.close()}
            >
              ×
            </button>
          </header>
        ) : (
          <header className="mb-5 flex items-center justify-between">
            <div className="min-w-0">
              <h2 className="text-xl font-bold">{title}</h2>
              {subtitle && (
                <p className="flex min-w-0 items-start gap-2 wrap-anywhere">
                  <FiGlobe className="mt-0.5 shrink-0" aria-hidden />
                  <span className="min-w-0">{subtitle}</span>
                </p>
              )}
            </div>
            <button
              aria-label="Close"
              className="size-9 shrink-0 rounded-full border text-lg"
              onClick={() => ref.current?.close()}
            >
              ×
            </button>
          </header>
        )}
        {opened && children}
      </dialog>
    </>
  );
}
type Item = { id: string; name: string };
export function Identity({
  operation,
  item,
  names,
  children,
}: {
  operation: string;
  item?: Item;
  names: Item[];
  children?: ReactNode;
}) {
  const [result, action, pending] = useActionState(updateBrand, "");
  const error = typeof result === "string" ? result : "";
  const createdId = typeof result === "string" ? null : result.createdId;
  const [name, setName] = useState(item?.name || "");
  const editing = operation === "create" || operation === "rename";
  const duplicate =
    editing &&
    names.some(
      (n) =>
        n.id !== item?.id &&
        n.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
  const deleting = operation === "archive";
  return (
    <form action={action} className="grid gap-4">
      <fieldset
        disabled={pending || !!createdId}
        className="grid min-w-0 gap-4"
      >
        <input type="hidden" name="operation" value={operation} />
        <input type="hidden" name="id" value={item?.id || ""} />
        {editing && (
          <label>
            Brand name
            <input
              className="mt-1 block w-full rounded-lg border p-3"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={150}
            />
          </label>
        )}
        {operation === "create" && (
          <>
            <label>
              Logo (optional, up to 800 KB)
              <input
                className="block w-full py-2"
                type="file"
                name="logo"
                accept="image/png,image/webp,image/jpeg"
              />
            </label>
            <BrandCategory />
          </>
        )}
        {children}
        {deleting && (
          <label>
            <input required type="checkbox" name="confirm" /> I confirm removal
            of this brand.
          </label>
        )}
      </fieldset>
      <p role="alert">
        {!createdId && duplicate
          ? "A brand with this name already exists. Please choose a different name."
          : error}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {createdId ? (
          <>
            <p
              role="status"
              className="font-semibold text-emerald-700 dark:text-emerald-300"
            >
              Brand created successfully.
            </p>
            <Link
              className="rounded-xl bg-primary p-3 font-bold text-black"
              href={`/dashboard/brands/${createdId}`}
            >
              Manage Brand
            </Link>
          </>
        ) : (
          <>
            {operation === "create" && (
              <button
                type="button"
                disabled
                className="rounded-xl border p-3 font-bold opacity-50"
              >
                Manage Brand
              </button>
            )}{" "}
            <button
              disabled={pending || duplicate || (editing && !name.trim())}
              className={
                deleting
                  ? "rounded-xl bg-red-700 p-3 text-white"
                  : "rounded-xl bg-primary p-3 font-bold text-black disabled:opacity-50"
              }
            >
              {pending
                ? "Saving…"
                : deleting
                  ? "Delete Brand"
                  : operation === "create"
                    ? "Create Brand"
                    : "Save"}
            </button>
          </>
        )}{" "}
      </div>
    </form>
  );
}

export function CopyUrl({ url }: { url: string }) {
  const [feedback, setFeedback] = useState("");
  return (
    <span>
      <button
        type="button"
        className="font-semibold underline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setFeedback("Copied");
          } catch {
            setFeedback("Copy failed");
          }
        }}
      >
        Copy URL
      </button>
      <span className="ml-2" role="status">
        {feedback}
      </span>
    </span>
  );
}

export function DomainForm({
  children,
  hostname,
}: {
  children: ReactNode;
  hostname: string;
}) {
  const [message, submit, pending] = useActionState(saveDomain, "");
  return (
    <form action={submit} className="grid gap-3">
      <input type="hidden" name="label" value={hostname} />
      <fieldset
        disabled={pending}
        className="flex flex-wrap items-center gap-3"
      >
        {children}
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export function ReceiptButton({ order }: { order: string }) {
  const [message, setMessage] = useState("");
  return (
    <div>
      <button
        type="button"
        className="font-semibold underline"
        onClick={async () => {
          try {
            const receipt = await paymentReceipt(order);
            const href = URL.createObjectURL(
              new Blob([receipt], { type: "text/plain" }),
            );
            const link = document.createElement("a");
            link.href = href;
            link.download = "buzzinbeats-payment-receipt.txt";
            link.click();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
          } catch {
            setMessage("Receipt unavailable.");
          }
        }}
      >
        Download receipt
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
