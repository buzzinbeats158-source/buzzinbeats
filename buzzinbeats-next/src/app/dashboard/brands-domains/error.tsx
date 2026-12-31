"use client";
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      Could not load or update your brands and domains.{" "}
      <button className="underline" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
