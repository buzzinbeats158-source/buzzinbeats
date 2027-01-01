type PageTypeIllustrationProps = {
  type: "direct" | "landing";
};

const qrModules = [
  [0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2],
  [4, 0], [5, 1], [4, 2], [6, 2], [3, 4], [4, 4], [6, 4], [3, 5], [5, 5], [6, 6],
];

function QrMark({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="26" height="26" rx="3" className="fill-white dark:fill-slate-800" />
      <path d="M3 3h8v8H3zM15 3h8v8h-8zM3 15h8v8H3z" className="fill-primary" />
      <path d="M5.5 5.5h3v3h-3zM17.5 5.5h3v3h-3zM5.5 17.5h3v3h-3z" className="fill-white" />
      {qrModules.slice(8).map(([cx, cy], index) => (
        <rect key={index} x={cx * 3.15 + 2} y={cy * 3.15 + 2} width="2.3" height="2.3" rx=".35" className="fill-slate-800 dark:fill-slate-100" />
      ))}
    </g>
  );
}

export function PageTypeIcon({ type }: PageTypeIllustrationProps) {
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-orange-100 text-primary dark:bg-orange-950/60">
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

export default function PageTypeIllustration({ type }: PageTypeIllustrationProps) {
  const landing = type === "landing";
  return (
    <svg aria-hidden="true" viewBox="0 0 360 190" className="h-auto w-full max-w-[360px] text-slate-900 dark:text-slate-100">
      <ellipse cx="180" cy="110" rx="164" ry="70" className="fill-orange-100/70 dark:fill-orange-950/35" />
      <QrMark x={34} y={82} />
      <path d="M70 95h52m-11-9 11 9-11 9" fill="none" stroke="var(--color-primary)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="130" y="20" width="91" height="158" rx="17" className="fill-slate-800 dark:fill-slate-200" />
      <rect x="135" y="25" width="81" height="147" rx="13" className="fill-white dark:fill-slate-900" />
      <rect x="163" y="29" width="26" height="4" rx="2" className="fill-slate-700 dark:fill-slate-300" />
      {landing ? (
        <>
          <rect x="142" y="40" width="67" height="47" rx="7" className="fill-orange-100 dark:fill-orange-950/70" />
          <circle cx="175" cy="60" r="12" className="fill-primary" />
          <path d="m172 55 9 5-9 5z" className="fill-white" />
          <rect x="148" y="94" width="55" height="6" rx="3" className="fill-slate-200 dark:fill-slate-700" />
          <rect x="148" y="105" width="55" height="6" rx="3" className="fill-slate-200 dark:fill-slate-700" />
          <rect x="142" y="120" width="30" height="38" rx="5" className="fill-orange-100 dark:fill-orange-950/70" />
          <rect x="178" y="120" width="31" height="38" rx="5" className="fill-orange-100 dark:fill-orange-950/70" />
          <rect x="148" y="126" width="18" height="15" rx="3" className="fill-primary" />
          <circle cx="193" cy="135" r="9" className="fill-primary" />
          <path d="M149 148h16m18 7h19" stroke="var(--color-primary)" strokeWidth="3" strokeLinecap="round" />
          {[
            [238, 49, "Products", "bag"],
            [238, 87, "Affiliate links", "link"],
            [238, 125, "Videos", "play"],
          ].map(([x, y, label, icon]) => (
            <g key={label}>
              <rect x={Number(x)} y={Number(y)} width="108" height="30" rx="8" className="fill-white dark:fill-slate-800" stroke="var(--color-primary)" strokeOpacity=".3" />
              {icon === "bag" ? <path d="M248 60h12l-1 10h-10zm3 0a3 3 0 0 1 6 0" fill="var(--color-primary)" /> : icon === "link" ? <path d="M249 100a4 4 0 0 1 0-6l3-3a4 4 0 0 1 6 5l-1 1m2-3a4 4 0 0 1 0 6l-3 3a4 4 0 0 1-6-5l1-1" fill="none" stroke="var(--color-primary)" strokeWidth="1.8" /> : <path d="m250 132 10 5-10 5z" fill="var(--color-primary)" />}
              <text x="266" y={Number(y) + 19} className="fill-slate-800 dark:fill-slate-100" fontSize="10" fontWeight="600">{label}</text>
            </g>
          ))}
        </>
      ) : (
        <>
          <rect x="145" y="45" width="61" height="104" rx="8" className="fill-slate-100 dark:fill-slate-800" />
          <rect x="145" y="45" width="61" height="43" rx="8" className="fill-orange-100 dark:fill-orange-950/70" />
          <rect x="145" y="80" width="61" height="8" className="fill-orange-100 dark:fill-orange-950/70" />
          <circle cx="175" cy="65" r="10" className="fill-primary" />
          <path d="m172 60 9 5-9 5z" className="fill-white" />
          <rect x="152" y="97" width="47" height="5" rx="2.5" className="fill-slate-300 dark:fill-slate-600" />
          <rect x="152" y="108" width="33" height="5" rx="2.5" className="fill-slate-300 dark:fill-slate-600" />
          <rect x="151" y="121" width="22" height="19" rx="4" className="fill-primary" />
          <rect x="177" y="121" width="22" height="19" rx="4" className="fill-orange-200 dark:fill-orange-900" />
          <path d="m157 130 5-5 5 5m15 3h12" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      <circle cx="180" cy="183" r="2" className="fill-slate-300 dark:fill-slate-600" />
    </svg>
  );
}
