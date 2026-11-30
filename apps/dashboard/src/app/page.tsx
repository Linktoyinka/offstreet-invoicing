import { HealthStatus } from "./health-status";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="mb-4 text-xl font-semibold">Offstreet Invoicing</h1>
      <HealthStatus />
    </main>
  );
}
