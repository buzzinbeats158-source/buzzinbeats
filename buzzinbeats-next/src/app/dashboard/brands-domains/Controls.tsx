"use client";
import { useActionState, useRef, useState, type ReactNode } from "react";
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
        className="m-auto max-h-[90dvh] w-[min(94vw,40rem)] rounded-2xl bg-white p-5 text-left text-sm font-normal text-slate-900 shadow-xl backdrop:bg-slate-950/40 dark:bg-slate-900 dark:text-white"
      >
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
