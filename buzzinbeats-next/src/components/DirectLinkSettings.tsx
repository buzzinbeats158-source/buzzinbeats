"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { FaFacebook, FaWhatsapp } from "react-icons/fa";
import DeletePageButton from "@/components/DeletePageButton";
import PagePublicationButton from "@/components/PagePublicationButton";

type EditAction = (data: FormData) => Promise<void>;

function Icon({ name, className = "" }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={`material-symbols-outlined shrink-0 ${className}`}>{name}</span>;
}

function EditDialog({ label, heading, name, value, action }: {
  label: string;
  heading: string;
  name: "title" | "destination_url";
  value: string;
  action: EditAction;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const destination = name === "destination_url";

  async function save(data: FormData) {
    setPending(true);
    setError("");
    try {
      await action(data);
      dialog.current?.close();
    } catch {
      setError(destination ? "Could not save. Check the destination URL and try again." : "Could not rename this link. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => { setError(""); dialog.current?.showModal(); }}
        className={destination
          ? "inline-flex items-center justify-center gap-1 rounded-xl border border-primary px-3 py-2 font-bold text-primary hover:bg-orange-50"
          : "grid justify-items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold hover:bg-slate-100 sm:px-4"}>
        <Icon name="edit" className={destination ? "text-xl" : "text-2xl"} />
        {label}
      </button>
      <dialog ref={dialog} aria-label={heading} onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl bg-white p-6 shadow-xl backdrop:bg-slate-900/50">
        <form key={value} action={save} className="grid gap-4">
          <h2 className="text-xl font-bold">{heading}</h2>
          <label className="grid gap-2 text-sm font-semibold">
            {destination ? "Destination URL" : "Link name"}
            <input name={name} type={destination ? "url" : "text"} defaultValue={value} required
              maxLength={destination ? 4096 : 50} className="w-full rounded-lg border border-slate-300 p-3 font-normal" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={pending} onClick={() => dialog.current?.close()} className="rounded-lg border border-slate-300 px-4 py-2">Cancel</button>
            <button disabled={pending} className="rounded-lg bg-primary px-4 py-2 font-bold text-white disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

const shareItem = "flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold hover:bg-slate-200 sm:gap-2 sm:text-base";
const detailRow = "flex w-full items-center gap-3 rounded-lg px-1 py-4 text-left hover:bg-slate-50 sm:gap-6 sm:px-2";

export default function DirectLinkSettings({
  pageId, title, pageNumber, published, publicUrl, destination, clicks, active,
  domainSelector, qrRetry, renameAction, destinationAction,
}: {
  pageId: number;
  title: string;
  pageNumber?: string | null;
  published: boolean;
  publicUrl: string;
  destination?: string | null;
  clicks: number;
  active: boolean;
  domainSelector: ReactNode;
  qrRetry: boolean;
  renameAction?: EditAction;
  destinationAction?: EditAction;
}) {
  const [copied, setCopied] = useState(false);
  const qr = `/api/pages/${pageId}/qr-code`;
  const back = "/dashboard/links-products?filter=direct";
  const shareUrl = encodeURIComponent(publicUrl);
  const live = published && active;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy your link", publicUrl);
    }
  }

  async function shareLink() {
    if (!navigator.share) {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title, url: publicUrl });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) await copyLink();
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 text-slate-950">
      <Link href={back} className="inline-flex items-center gap-2 font-bold text-primary sm:text-xl">
        <Icon name="arrow_back" /> My Links
      </Link>
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-md sm:p-7">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-slate-200 pb-5 sm:pb-6">
          <div className="flex w-full min-w-0 items-center gap-3 min-[480px]:w-auto min-[480px]:flex-1 sm:gap-5">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-orange-100 text-primary sm:size-16">
              <Icon name="link" className="text-3xl sm:text-4xl" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="break-words text-lg font-extrabold tracking-tight sm:text-3xl">{[pageNumber, title].filter(Boolean).join(" ")}</h1>
                <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800 sm:text-sm">Direct Link</span>
              </div>
              <a href={publicUrl} target="_blank" rel="noopener" className="mt-1 flex items-center gap-1 text-sm font-semibold text-slate-700 hover:text-primary sm:text-lg">
                <span className="truncate" title={publicUrl}>{publicUrl.replace(/^https?:\/\//, "")}</span>
                <Icon name="open_in_new" className="text-base" />
              </a>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 divide-x divide-slate-200">
            {renameAction && <div className="pr-2"><EditDialog label="Rename" heading="Rename link" name="title" value={title} action={renameAction} /></div>}
            <DeletePageButton pageId={pageId} title={title} returnTo={back}
              className="grid justify-items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-red-700 hover:bg-red-50 sm:px-4">
              <Icon name="delete" className="text-2xl" /> Delete
            </DeletePageButton>
          </div>
        </header>

        {domainSelector}
        {qrRetry && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Draft saved. Check QR customization and use Download QR to retry.</p>}
        <div className="grid items-start gap-4 py-5 min-[480px]:grid-cols-[auto_minmax(0,1fr)] sm:gap-7">
          <div className="mx-auto w-32 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm sm:w-48">
            <Image unoptimized src={qr} alt="Public link QR code" width={192} height={192} className="h-auto w-full rounded-xl" />
          </div>
          <div className="min-w-0 space-y-2">
            <h2 className="font-bold text-slate-700 sm:text-xl">Destination URL <span className="font-normal">(Redirects to)</span></h2>
            {destination ? (
              <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                <a href={destination} target="_blank" rel="noopener" title={destination}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-3 py-3 font-semibold hover:bg-slate-100 sm:gap-4 sm:px-4 sm:text-xl">
                  <Icon name="link" className="text-slate-700" />
                  <span className="flex-1 truncate">{destination}</span>
                  <Icon name="open_in_new" className="text-slate-700" />
                </a>
                {destinationAction && <EditDialog label="Edit" heading="Edit destination URL" name="destination_url" value={destination} action={destinationAction} />}
              </div>
            ) : <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">No destination set</p>}
            <details>
              <summary className={`inline-flex cursor-pointer list-none items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden ${live ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-700"}`}>
                <Icon name={live ? "check_circle" : "info"} className="text-lg" />
                {live ? "Active" : published ? "Inactive" : "Draft"} · Clicks: {clicks.toLocaleString()}
              </summary>
              <div className="mt-2">
                <PagePublicationButton pageId={pageId} isPublished={published} />
              </div>
            </details>
          </div>
        </div>

        <div className="grid grid-cols-4 divide-x divide-slate-200 rounded-2xl bg-slate-100/80 px-1 py-2 sm:p-3">
          <button type="button" onClick={copyLink} className={shareItem}>
            <Icon name="content_copy" className="text-2xl text-violet-800 sm:text-3xl" /> <span aria-live="polite">{copied ? "Copied" : "Copy Link"}</span>
          </button>
          <a href={`https://wa.me/?text=${shareUrl}`} target="_blank" rel="noopener" className={shareItem}>
            <FaWhatsapp aria-hidden="true" className="size-6 text-green-700 sm:size-8" /> WhatsApp
          </a>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`} target="_blank" rel="noopener" className={shareItem}>
            <FaFacebook aria-hidden="true" className="size-6 text-blue-700 sm:size-8" /> Facebook
          </a>
          <button type="button" onClick={shareLink} className={shareItem}>
            <Icon name="share" className="text-2xl text-violet-800 sm:text-3xl" /> Share
          </button>
        </div>

        <div className="my-4 grid gap-2 border-y border-slate-200 py-4 min-[480px]:grid-cols-2 sm:my-5 sm:gap-5 sm:px-4 sm:py-5">
          <Link href={`/dashboard/pages/create?edit=${pageId}&qr=1`}
            className="flex items-center justify-center gap-2 rounded-xl border border-violet-700 bg-violet-50 px-3 py-3 font-bold text-violet-800 hover:bg-violet-100 sm:text-lg">
            <Icon name="palette" /> Customize QR
          </Link>
          <div className="flex min-w-0 rounded-xl bg-primary text-white">
            <a href={qr} className="flex flex-1 items-center justify-center gap-2 rounded-l-xl px-2 py-3 font-bold hover:bg-black/10 sm:text-lg">
              <Icon name="download" /> Download QR
            </a>
            <details className="relative flex border-l border-white/35">
              <summary aria-label="QR download formats" className="grid h-full cursor-pointer list-none place-items-center rounded-r-xl px-2 hover:bg-black/10 sm:px-4 [&::-webkit-details-marker]:hidden">
                <Icon name="expand_more" />
              </summary>
              <div className="absolute right-0 top-full z-10 mt-2 grid min-w-36 rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold text-slate-900 shadow-lg">
                <a href={qr} className="rounded-lg px-3 py-2 hover:bg-slate-100">Download PNG</a>
                <a href={qr + "?format=svg"} className="rounded-lg px-3 py-2 hover:bg-slate-100">Download SVG</a>
              </div>
            </details>
          </div>
        </div>

        {destination && (
          <a href={destination} target="_blank" rel="noopener" className={detailRow}>
            <Icon name="open_in_new" className="text-3xl text-slate-700" />
            <span className="flex-1"><strong className="block sm:text-lg">Open Destination</strong><span className="text-sm text-slate-700 sm:text-base">Visit the current target URL</span></span>
            <Icon name="chevron_right" className="text-slate-700" />
          </a>
        )}
        <details className="group border-t border-slate-200">
          <summary className={`${detailRow} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
            <Icon name="bar_chart" className="text-3xl text-slate-700" />
            <span className="flex-1"><strong className="block sm:text-lg">Link Analytics</strong><span className="text-sm text-slate-700 sm:text-base">View clicks and performance</span></span>
            <Icon name="chevron_right" className="text-slate-700 group-open:rotate-90" />
          </summary>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 text-sm">
            <span>Total clicks <strong className="ml-2">{clicks.toLocaleString()}</strong></span>
            <Link href="/dashboard/analytics" className="font-semibold text-primary hover:underline">Open dashboard analytics</Link>
          </div>
        </details>
      </section>
    </div>
  );
}
