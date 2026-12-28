"use client";
import { useState, useEffect } from "react";
export default function AmazonSettings({ guide }: { guide: string | null }) {
  const [info, setInfo] = useState<{
    enabled: boolean;
    status: string;
    tracking_id?: string;
    last_verified_at?: string;
  }>();
  const [message, setMessage] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setInfo(await (await fetch("/api/amazon")).json());
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section
      id="integrations"
      className="mb-6 rounded-3xl bg-white p-8 shadow-sm"
    >
      <h2 className="text-xl font-bold">Integrations</h2>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <h3 className="font-bold text-slate-900">
          Amazon Creators API · India
        </h3>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
          {info?.status ?? "Checking…"}
        </span>
      </div>
      {info?.tracking_id && (
        <p className="mt-2 text-sm">
          {info.tracking_id} · Last verified{" "}
          {new Date(info.last_verified_at!).toLocaleString()}
        </p>
      )}
      <p className="mt-2 text-sm text-slate-600">
        Use the tracking ID and API credentials from the same Amazon Associates
        account. Test the connection, then save it to import products by ASIN.
      </p>
      <div className="my-4 flex flex-wrap items-center gap-5 text-sm font-semibold">
        {guide && (
          <a
            href={guide}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-white"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              play_circle
            </span>
            Watch setup guide
          </a>
        )}
        <a
          className="text-primary underline"
          target="_blank"
          rel="noopener noreferrer"
          href="https://affiliate-program.amazon.in/creatorsapi/docs/"
        >
          How to obtain credentials
        </a>
      </div>
      {info && !info.enabled && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Credential entry and saving are paused pending Amazon authorization.
          You can still paste affiliate links manually.
        </p>
      )}
      <form
        className="mt-4 grid gap-3 text-sm"
        autoComplete="off"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
            "value",
          );
          if (!info?.enabled && action !== "disconnect") return;
          const fields = Object.fromEntries(new FormData(form));
          setBusy(true);
          try {
            const response = await fetch("/api/amazon", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...fields,
                action,
              }),
            });
            setMessage((await response.json()).message);
            if (response.ok && action !== "test") {
              form.reset();
              setShow(false);
              await refresh();
            }
          } catch {
            setMessage("Connection Failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset
          disabled={!info?.enabled || busy}
          className="grid min-w-0 gap-4 disabled:opacity-75"
        >
          <div className="grid gap-4 md:grid-cols-3">
            {Object.entries({
              tag: "Store ID / Tracking ID",
              id: "Credential ID (API key)",
              secret: "Credential Secret",
            }).map(([name, label]) => (
              <label
                key={name}
                className="min-w-0 font-semibold text-slate-700"
              >
                {label}
                <div className="mt-2 flex rounded-xl border border-slate-200 focus-within:border-primary">
                  <input
                    className="min-w-0 flex-1 rounded-xl p-3 font-normal outline-none disabled:bg-slate-50"
                    required
                    name={name}
                    autoComplete="off"
                    placeholder={name === "tag" ? "yourstore-21" : label}
                    type={name === "secret" && !show ? "password" : "text"}
                  />
                  {name === "secret" && (
                    <button
                      type="button"
                      className="px-3 text-primary"
                      onClick={() => setShow(!show)}
                    >
                      {show ? "Hide" : "Show"}
                    </button>
                  )}
                </div>
              </label>
            ))}
          </div>
          {info?.enabled && (
            <label>
              Product ASIN for verification
              <input
                className="ml-2 rounded-lg border p-2"
                required
                name="asin"
                maxLength={10}
                placeholder="10 characters"
                onChange={(e) =>
                  (e.target.value = e.target.value.toUpperCase())
                }
              />
              <input type="hidden" name="version" value="3.2" />
              <span className="ml-2 text-xs">
                India · Credential version 3.2
              </span>
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              className="rounded-xl border px-4 py-3 font-semibold disabled:cursor-not-allowed"
              value="test"
            >
              Test Connection
            </button>
            <button
              className="rounded-xl bg-primary px-4 py-3 font-semibold text-white disabled:cursor-not-allowed"
              value="save"
            >
              {info?.tracking_id ? "Update Credentials" : "Save Connection"}
            </button>
          </div>
        </fieldset>
        {info?.tracking_id && (
          <button disabled={busy} formNoValidate value="disconnect">
            Disconnect Amazon Account
          </button>
        )}
        <p role="status">{busy ? "Checking…" : message}</p>
      </form>
    </section>
  );
}
