import { Suspense } from "react";
import { SiteShell } from "@/components/SiteShell";
import { CustomerCheckout } from "@/components/CustomerCheckout";

async function PayContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const merchant = typeof sp.merchant === "string" ? sp.merchant : "";
  const amount = typeof sp.amount === "string" ? Number(sp.amount) : 0;
  const currency = typeof sp.currency === "string" ? sp.currency : "USD";
  const note = typeof sp.note === "string" ? sp.note : "";

  return (
    <CustomerCheckout
      merchant={merchant}
      amount={amount}
      currency={currency}
      note={note}
    />
  );
}

export default function PayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <SiteShell>
      <Suspense
        fallback={
          <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Loading checkout…
          </div>
        }
      >
        <PayContent searchParams={searchParams} />
      </Suspense>
    </SiteShell>
  );
}
