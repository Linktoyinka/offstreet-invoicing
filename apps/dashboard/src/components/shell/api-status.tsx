"use client";

import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/client";

const timeFormat = new Intl.DateTimeFormat("en-CA", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Regina",
});

/** Small line under the nav that proves the tRPC round trip is alive. */
export function ApiStatus() {
  const trpc = useTRPC();
  const health = useQuery({ ...trpc.health.queryOptions(), refetchInterval: 60_000 });

  let text = "Checking API";
  if (health.isError) {
    text = "API unreachable";
  } else if (health.data) {
    const at = timeFormat.format(health.data.checkedAt);
    const storage = {
      ok: "MySQL connected",
      unreachable: "MySQL unreachable",
      memory: "Sample data in memory",
    }[health.data.dependencies.database];
    text = `${storage}, checked ${at}`;
  }

  return (
    <p role="status" className="text-xs text-neutral-500">
      {text}
    </p>
  );
}
