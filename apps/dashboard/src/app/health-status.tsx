"use client";

import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

const timeFormat = new Intl.DateTimeFormat("en-CA", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Regina",
});

export function HealthStatus() {
  const trpc = useTRPC();
  const health = useQuery(trpc.health.queryOptions());

  if (health.isPending) return <p role="status">Checking the API...</p>;
  if (health.isError) return <p role="alert">API unreachable: {health.error.message}</p>;

  const { data } = health;
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
      <dt>Status</dt>
      <dd>{data.status}</dd>
      <dt>Service</dt>
      <dd>{data.service}</dd>
      <dt>Checked at</dt>
      {/* checkedAt arrives as a real Date thanks to superjson */}
      <dd>{timeFormat.format(data.checkedAt)} (Regina)</dd>
      <dt>Database</dt>
      <dd>{data.dependencies.database.replace("_", " ")}</dd>
    </dl>
  );
}
