"use client";
import Image from "next/image";

import { useState, useRef } from "react";
import type { Flags } from "@/lib/features";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import PagePublicationButton from "@/components/PagePublicationButton";

export default function PageHeaderCard({
  flags,
  page,
  publicUrl,
}: {
  flags: Flags;
  page: {
    id: number;
    page_id: string | null;
    page_number?: string;
    title: string;
    description: string | null;
    public_username: string;
    slug: string;
    is_published: boolean;
  };
  publicUrl: string;
}) {
  const [copied, setCopied] = useState(false);

  const retry = useSearchParams().get("qr") === "retry";
  const dialog = useRef<HTMLDialogElement>(null);
  const qr = `/api/pages/${page.id}/qr-code`;
  const settings = `/dashboard/pages/create?edit=${page.id}`;
  function copyLink() {
    if (!navigator.clipboard) {
      window.prompt("Copy your page URL", publicUrl);
      return;
    }
    navigator.clipboard
      .writeText(publicUrl)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => window.prompt("Copy your page URL", publicUrl));
  }

  return (
    <header className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold">
      <div className="min-w-0 flex-auto">
        <h1 className="text-xl font-bold">{page.page_number} {page.title}</h1>
        <p className="break-all text-xs text-slate-500">{publicUrl}</p>
      </div>
      {retry && (
        <p role="alert" className="w-full text-amber-800">
          Draft saved. Check QR customization and use Download QR to retry.
        </p>
      )}
      <button onClick={copyLink}>{copied ? "Copied" : "Copy Link"}</button>
      <button onClick={() => dialog.current?.showModal()}>QR Code</button>
      <a className="text-primary" href={qr}>
        Download QR
      </a>
      {flags.create && <Link href={settings}>Page Settings</Link>}
      <Link href={settings+"&qr=1"}>Customize QR Code</Link>
      <a href={"https://wa.me/?text="+encodeURIComponent(publicUrl)} target="_blank" rel="noopener">WhatsApp</a>
      <a href={"https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(publicUrl)} target="_blank" rel="noopener">Facebook</a>
      <a target="_blank" rel="noopener" href={publicUrl}>
        View Page
      </a>
      <span className="text-xs text-slate-500">
        {page.is_published ? "Published version" : "Draft · Only you can preview"}
      </span>
      <PagePublicationButton pageId={page.id} isPublished={page.is_published} />
      <dialog ref={dialog} className="fixed m-auto rounded-xl p-5 backdrop:bg-black/40">
        <div className="grid gap-3 text-center">
          <Image unoptimized height={220} src={qr} alt="QR Code" width="220" />
          <a href={qr}>Download PNG</a>
          <a href={qr + "?format=svg"}>Download SVG</a>
          <button onClick={copyLink}>{copied ? "Copied" : "Copy Link"}</button>
          {flags.create && (
            <Link className="text-primary" href={settings + "&qr=1"}>
              Customize QR Code
            </Link>
          )}
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </header>
  );
}
