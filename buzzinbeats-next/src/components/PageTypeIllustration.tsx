type PageTypeIllustrationProps = {
  type: "direct" | "landing";
};

export function PageTypeIcon({ type }: PageTypeIllustrationProps) {
  return (
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-orange-50 text-primary dark:bg-orange-950/60">
      {type === "direct" ? (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 13.5 8.5 15a4 4 0 0 1-5.7-5.7l3-3a4 4 0 0 1 5.7 0" />
          <path d="m14 10.5 1.5-1.5a4 4 0 0 1 5.7 5.7l-3 3a4 4 0 0 1-5.7 0" />
          <path d="m8 16 8-8" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3 9 5-9 5-9-5 9-5Z" />
          <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
        </svg>
      )}
    </span>
  );
}


export function QrMark({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" width="40" height="40" className={className} viewBox="0 0 21 21" fill="currentColor">
      <path fillRule="evenodd" d="M0 0h7v7H0zM1.5 1.5v4h4v-4zM14 0h7v7h-7zM15.5 1.5v4h4v-4zM0 14h7v7H0zM1.5 15.5v4h4v-4z"/>
      <path d="M2.5 2.5h2v2h-2zM16.5 2.5h2v2h-2zM2.5 16.5h2v2h-2z"/>
      <path className="fill-slate-800 dark:fill-slate-100" d="M8 0h2v2H8zM11 1h2v4h-2V4H9v2H8V3h3zM9 7h3v2h3V8h3v2h-2v2h-3v-2H9zM19 8h2v4h-2zM0 8h3v2H0zM4 9h3V8h1v4H5v-1H4zM1 11h2v2H1zM9 11h2v3H9zM12 13h3v2h-3zM16 13h4v2h-2v2h-2zM8 15h2v2H8zM11 16h3v3h-2v-1h-1zM8 19h3v2H8zM15 18h2v2h-2zM19 17h2v4h-3v-2h1z"/>
    </svg>
  );
}

function ScanTile() {
  return (
    <>
      <path d="M17 33l7 3m0-12 4 7m6-10v7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
      <rect x="20" y="39" width="54" height="54" rx="9" className="fill-white dark:fill-slate-800"/>
      <g transform="translate(27 46)">
        <QrMark className="size-10" />
      </g>
    </>
  );
}

function Phone({ landing }: { landing: boolean }) {
  return (
    <g transform={landing ? "translate(88 4)" : "translate(119 8)"}>
      <rect width="64" height={landing ? 126 : 103} rx="10" className="fill-slate-800 dark:fill-slate-300"/>
      <rect x="3" y="3" width="58" height={landing ? 120 : 97} rx="7" className="fill-white dark:fill-slate-900"/>
      <path d="M20 2h24q0 6-5 6H25q-5 0-5-6" className="fill-slate-800 dark:fill-slate-300"/>
      {landing ? (
        <>
          <rect x="7" y="12" width="50" height="30" rx="4" className="fill-orange-300"/>
          <circle cx="38" cy="20" r="4" fill="white"/>
          <path d="M8 36l16-14 9 10 9-7 14 14v2H8z" className="fill-primary"/>
          <circle cx="32" cy="43" r="7" className="fill-orange-200 stroke-white" strokeWidth="2"/>
          <path d="M23 55h18" stroke="currentColor" strokeWidth="3"/>
          <path d="M13 61h38m-34 5h30M9 109h18m9 0h18M9 114h14m13 0h14" className="stroke-slate-300 dark:stroke-slate-600" strokeWidth="3"/>
          <rect x="7" y="74" width="23" height="21" rx="4" className="fill-orange-100"/>
          <rect x="34" y="74" width="23" height="21" rx="4" className="fill-orange-100"/>
          <path d="M12 91l1-10h11l1 10zM15 81a3 3 0 0 1 7 0" fill="currentColor" stroke="currentColor"/>
          <path d="M39 87v-2a7 7 0 0 1 14 0v2m-13-2v5m12-5v5" fill="none" className="stroke-slate-800" strokeWidth="3"/>
          <path d="M10 100h17m10 0h17" stroke="currentColor" strokeWidth="6" strokeLinecap="round"/>
        </>
      ) : (
        <>
          <rect x="7" y="26" width="50" height="36" rx="4" fill="#ffb7a5"/>
          <rect x="14" y="32" width="36" height="24" rx="5" fill="#ed2016"/>
          <path d="m28 38 10 6-10 6z" fill="white"/>
          <path d="M9 68h32M9 74h46M9 80h33M9 86h46M9 92h25" className="stroke-slate-300 dark:stroke-slate-600" strokeWidth="3" strokeLinecap="round"/>
        </>
      )}
    </g>
  );
}

const destinations = [
  ["Products", "M8 7h3l2 9h10l2-7H12m3 10h1m5 0h1"],
  ["Affiliate Links", "M11 15l5-5a4 4 0 0 1 6 6l-3 3m2-6-6 6a4 4 0 0 1-6-6l3-3"],
  ["Videos", "M10 9h13v10H10zM15 12l4 2-4 2z"],
  ["Other Links", "M9 14h14m-7-7a7 7 0 1 0 .01 0m0 0q-6 7 0 14 6-7 0-14"],
];

export default function PageTypeIllustration({ type }: PageTypeIllustrationProps) {
  const landing = type === "landing";
  return (
    <div aria-hidden="true" className="mt-auto w-full text-primary">
      <svg viewBox="0 0 240 138" className="mx-auto block w-full max-w-[300px]">
        <ellipse cx="116" cy="78" rx="105" ry="53" transform="rotate(-9 116 78)" className="fill-orange-50 dark:fill-orange-950/60"/>
        <g className="drop-shadow-sm">
          <ScanTile />
          <Phone landing={landing}/>
        </g>
        <path d={landing ? "M74 67q6-5 12-3l-5-4m5 4-5 5" : "M81 68q12-9 29-5l-8-6m8 6-9 5"} stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none"/>
        {landing && <>
          <path d="M152 52h8V21q0-4 5-4h3m-8 30h8m-8 0v56q0 4 5 4h3m-8-30h8" fill="none" stroke="currentColor" strokeWidth="1.5"/>
          {destinations.map(([name, path], index) => (
            <g key={name} transform={`translate(166 ${4 + index * 30})`}>
              <rect width="73" height="25" rx="6" className="fill-white stroke-slate-200 dark:fill-slate-800 dark:stroke-slate-700"/>
              <path d={path} transform="translate(-2 0) scale(.9)" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <text x="23" y="16" fontSize="7.4" fontWeight="700" className="fill-slate-900 dark:fill-white">{name}</text>
            </g>
          ))}
        </>}
      </svg>
      {!landing && <div className="flex justify-center gap-2 pb-1 text-[clamp(8px,1.35vw,11px)] font-medium text-slate-700 dark:text-slate-200">
        <span className="rounded-full bg-slate-100 px-2 py-1 dark:bg-slate-800">From QR (e.g., YouTube)</span>
        <span className="rounded-full bg-slate-100 px-2 py-1 dark:bg-slate-800">↗ To a Single Page</span>
      </div>}
    </div>
  );
}
