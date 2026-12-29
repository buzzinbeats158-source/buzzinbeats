// The Node cron worker owns leases and pins DNS on every hop.
// Retire the old Edge schedule before applying the master-link migration.
Deno.serve(() => new Response("Use the product master cron worker", { status: 410 }));
