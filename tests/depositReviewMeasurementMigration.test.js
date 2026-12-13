import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A deposit paid through an outdated checkout is recorded in the payment
// ledger and sent to staff review (state payment_review). It must not become a
// paid conversion. The ledger row is inserted before apply_booking_journey sets
// the new state, so the deposit triggers must decide at the end of the
// transaction, from the journey state the payment actually produced.
const file = resolve(
  process.cwd(),
  "supabase/migrations/20261213120000_paid_conversions_only_for_confirmed_deposits.sql",
);
const sql = () => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

const functionBody = (name) => {
  const match = sql().match(
    new RegExp(`create or replace function public\\.${name}\\(\\)[\\s\\S]*?end \\$\\$;`, "i"),
  );
  expect(match, `${name} is redefined`).not.toBeNull();
  return match[0];
};

describe("paid conversions only for deposits that confirm the booking", () => {
  it("ships as an additive migration", () => {
    expect(existsSync(file)).toBe(true);
    expect(sql()).not.toMatch(/\b(drop table|delete from|truncate|alter table)\b/i);
  });

  for (const [fn, trigger] of [
    ["queue_verified_deposit_measurement", "queue_verified_deposit_measurement"],
    ["queue_booking_ga4_purchase", "queue_booking_ga4_purchase"],
  ]) {
    it(`${fn} queues nothing unless the payment left the journey confirmed`, () => {
      const body = functionBody(fn);
      expect(body).toMatch(
        /if not exists \(\s*select 1 from public\.booking_journeys j\s+where j\.booking_id = new\.booking_id and j\.state = 'confirmed'\s*\) then return new; end if;/i,
      );
      // The existing kind, amount and Stripe-session checks stay in place.
      expect(body).toMatch(/new\.kind not in \('deposit','manual_deposit'\) or new\.amount_pence <= 0/i);
      expect(body).toMatch(/new\.external_id !~ '\^cs_\[A-Za-z0-9_-\]\{1,196\}\$'/);
    });

    it(`${trigger} runs at commit, after the journey state is written`, () => {
      expect(sql()).toMatch(
        new RegExp(
          `drop trigger if exists ${trigger} on public\\.booking_journey_payments;\\s*` +
          `create constraint trigger ${trigger}\\s+after insert on public\\.booking_journey_payments\\s+` +
          `deferrable initially deferred\\s+for each row execute function public\\.${fn}\\(\\);`,
          "i",
        ),
      );
    });
  }

  it("keeps the Ads amount, currency and payment type from the ledger row", () => {
    const body = functionBody("queue_verified_deposit_measurement");
    expect(body).toMatch(/'deposit_paid',\s*'booking:' \|\| new\.booking_id::text \|\| ':deposit_paid'/);
    expect(body).toMatch(/new\.amount_pence,\s*new\.currency,/);
    expect(body).toMatch(/then 'stripe_deposit' else 'bank_transfer_deposit' end/);
  });

  it("keeps the GA4 enqueue failure isolated from the payment", () => {
    expect(functionBody("queue_booking_ga4_purchase")).toMatch(
      /exception when others then\s+raise warning 'booking_ga4_purchase_enqueue_failed';\s+return new;/i,
    );
  });
});
