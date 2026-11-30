import type { Metadata } from "next";
import { Suspense } from "react";
import { PayView } from "@/components/pay/pay-view";

export const metadata: Metadata = { title: "Pay invoice", robots: { index: false, follow: false } };

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense>
      <PayView token={token} />
    </Suspense>
  );
}
