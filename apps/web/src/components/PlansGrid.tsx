"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PLANS, formatPrice } from "@davimax/core/plans";
import VitraPricing, { type VitraBilling, type VitraPlan } from "./ui/vitra-glass-pricing";
import { usePlan } from "./PlanProvider";

const euros = (cents: number) => Math.round(cents) / 100;

/** TV plans as water-glass cards (Vitra). The switch shows yearly billing as a monthly price. */
export function PlansGrid() {
  const router = useRouter();
  const { plan: current, setPlan, mode, billing } = usePlan();
  const [note, setNote] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const plan = useRef<HTMLInputElement>(null);
  const interval = useRef<HTMLInputElement>(null);

  const plans: VitraPlan[] = PLANS.map((p) => ({
    id: p.id,
    name: p.name,
    monthly: euros(p.priceMonthlyCents),
    yearly: euros(p.priceYearlyCents / 12),
    features: p.highlights,
    popular: p.id === "standard",
  }));

  const choose = (p: VitraPlan, b: VitraBilling) => {
    setNote("");
    if (mode !== "live") {
      setPlan(p.id as (typeof PLANS)[number]["id"]);
      setNote(`Demo mode: you are now on ${p.name}.`);
      return;
    }
    if (p.id === current) {
      setNote(`${p.name} is already your plan.`);
      return;
    }
    if (p.id === "free") {
      router.push("/account");
      return;
    }
    if (!billing) {
      setNote("Paid plans are coming soon.");
      return;
    }
    if (form.current && plan.current && interval.current) {
      plan.current.value = p.id;
      interval.current.value = b;
      form.current.submit();
    }
  };

  return (
    <div className="mt-10">
      <VitraPricing
        plans={plans}
        defaultSelected={current}
        currency="€"
        ctaLabel="Choose this plan"
        labels={{
          switch: "Billed yearly",
          per: "/mo",
          meta: (p, yearly) => {
            const src = PLANS.find((x) => x.id === p.id)!;
            const specs = `${src.ads ? "With ads" : "No ads"} · ${src.maxQuality} · ${src.screens} screen${src.screens > 1 ? "s" : ""}`;
            if (p.monthly === 0) return specs;
            return yearly ? `${formatPrice(src.priceYearlyCents)} billed yearly` : specs;
          },
          badge: "2 months free",
          popular: "Most popular",
          free: "Free",
          done: mode === "live" ? "One moment" : "Plan selected",
          announceOn: "Yearly prices shown, two months free.",
          announceOff: "Monthly prices shown.",
          section: "Davimaxx TV plans",
        }}
        onSelect={choose}
      />
      <form ref={form} action="/api/checkout" method="post" hidden>
        <input ref={plan} type="hidden" name="plan" />
        <input ref={interval} type="hidden" name="interval" />
      </form>
      <p className="mt-4 text-center text-xs text-mist/70" aria-live="polite">
        {note || (mode === "demo" ? "Demo mode: choosing a plan switches it instantly so you can preview the experience." : "")}
      </p>
    </div>
  );
}
