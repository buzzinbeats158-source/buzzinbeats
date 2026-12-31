"use client";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { FiGlobe, FiMousePointer } from "react-icons/fi";
import { updateBrand } from "./actions";
export function Modal({
  title,
  children,
  style,
}: {
  title: string;
  children: ReactNode;
  style?: string;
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
        {title}
      </button>
      <dialog
        aria-label={title}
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
              <p className="mt-1 text-slate-700 sm:text-base">
                {title === "Renew Domain"
                  ? "Extend your subdomain’s validity."
                  : "Activate a premium subdomain for your brand."}
              </p>
            </div>
            <div
              aria-hidden="true"
              className="relative ml-auto hidden h-16 w-32 -rotate-6 skew-x-[-14deg] rounded-xl border-2 border-white bg-linear-to-br from-white to-orange-200 px-4 pt-5 text-xl font-black italic text-orange-700 shadow-lg shadow-orange-300 before:absolute before:inset-x-0 before:top-0 before:h-3 before:rounded-t-xl before:bg-linear-to-r before:from-orange-400 before:to-orange-700 md:block"
            >
              www.
              <FiMousePointer className="absolute -right-3 -bottom-4 size-11 fill-orange-700 text-white drop-shadow-md" />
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
            <h2 className="text-xl font-bold">{title}</h2>
            <button
              aria-label="Close"
              className="size-9 rounded-full border text-lg"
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
  const [error, action, pending] = useActionState(updateBrand, "");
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
          <label>
            Category (optional)
            <input
              name="category"
              className="mt-1 block w-full rounded-lg border p-3"
            />
          </label>
        </>
      )}
      {children}
      {deleting && (
        <label>
          <input required type="checkbox" name="confirm" /> I confirm removal of
          this brand.
        </label>
      )}
      <p role="alert">
        {duplicate
          ? "A brand with this name already exists. Please choose a different name."
          : error}
      </p>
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
    </form>
  );
}
