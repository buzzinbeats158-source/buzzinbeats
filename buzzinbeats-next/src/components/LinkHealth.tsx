const styles = {
  broken: "bg-red-100 text-red-800",
  warning: "bg-amber-100 text-amber-800",
  healthy: "bg-green-100 text-green-800",
  unchecked: "bg-slate-100 text-slate-600",
};

export default function LinkHealth({ status, issuesOnly = false }: { status?: string | null; issuesOnly?: boolean }) {
  if (issuesOnly && status !== "broken" && status !== "warning") return null;
  const state = status === "broken" || status === "warning" || status === "healthy" ? status : "unchecked";
  return <span className={`inline-block w-fit whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold capitalize ${styles[state]}`}>
    {state === "broken" ? "Broken link" : state}
  </span>;
}
