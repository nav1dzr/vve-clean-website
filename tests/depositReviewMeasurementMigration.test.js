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
const claim = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261216120000_booking_request_and_deposit_claim.sql"),
  "utf8",
).replace(/\r\n/g, "\n");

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
      expect(body).toContain("new.kind not in ('deposit','manual_deposit')");
      expect(body).toContain("if not public.booking_deposit_matches_agreement(new, now()) then return new; end if;");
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

  it("requires both a staff offer and confirmation caused by this payment", () => {
    expect(sql()).toContain("j.state = 'confirmed'");
    expect(sql()).toContain("j.snapshot->>'paymentPlan' = 'deposit_after_agreement'");
    expect(sql()).toContain("a.event_type = 'agreement_sent' and a.actor ~* staff_pattern");
    expect(sql()).toContain("a.details #>> '{changes,offer_version}' = j.offer_version::text");
    expect(sql()).toContain("r.created_at = p_queued_at");
    expect(sql()).toContain("r.details #>> '{changes,state}' = 'confirmed'");
    expect(sql()).toContain("greatest(p.created_at, r.created_at) < (a.details #>> '{changes,hold_until}')::timestamptz");
    expect(sql()).toContain("p.amount_pence = 3000 and p.currency = 'gbp'");
    expect(sql()).toContain("j.refunded_pence = 0");
    expect(sql()).toContain("other.kind in ('deposit','manual_deposit','refund')");
  });

  it("matches the last recorded card session or the verified bank deposit for this booking", () => {
    expect(sql()).toContain("r.event_type = 'stripe_payment_received' and r.actor = 'stripe'");
    expect(sql()).toContain("k.event_type = 'checkout_reserved'");
    expect(sql()).toContain("k.details #>> '{changes,checkout_kind}' = 'deposit'");
    expect(sql()).toContain("p.created_at >= date_trunc('second', k.created_at)");
    expect(sql()).toContain("c.event_type in ('checkout_ready','checkout_recovered')");
    expect(sql()).toContain("order by c.revision desc limit 1");
    expect(sql()).toContain("r.event_type = 'bank_deposit_received' and r.actor ~* staff_pattern");
    expect(sql()).toContain("starts_with(p.external_id, 'bank-deposit:' || p.booking_id::text || ':')");
    expect(functionBody("queue_verified_deposit_measurement")).toContain("case when new.kind='deposit' then new.external_id else null end");
  });

  it("excludes sandbox session IDs from Ads and flags them for GA4 suppression", () => {
    expect(functionBody("queue_verified_deposit_measurement")).toContain("not starts_with(new.external_id, 'cs_live_')");
    expect(functionBody("queue_booking_ga4_purchase")).toContain("starts_with(new.external_id, 'cs_test_')");
  });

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

describe("optional request and deposit claim", () => {
  it("leaves existing scopes and historical records untouched", () => {
    expect(claim).not.toMatch(/\b(drop|delete from|truncate|alter table|insert into)\b/i);
    expect(claim).not.toMatch(/\bclaim_booking_(request_)?measurements\(/);
    expect(claim).not.toMatch(/booking_confirmed|booking_request_qualified|booking_ga4|email_sha256|phone_sha256/);
    expect(claim).toContain("o.event_name = 'booking_request_submitted'");
    expect(claim).toContain("o.event_name = 'deposit_paid'");
    expect(claim).toContain("o.canonical_event_version = 2");
  });

  it("checks both timestamps and refuses an unbounded or earlier deposit window", () => {
    expect(claim).toContain("p_since is null or not isfinite(p_since)");
    expect(claim).toContain("p_deposit_since is null or not isfinite(p_deposit_since)");
    expect(claim).toContain("p_deposit_since < p_since");
    for (const param of ["p_since", "p_deposit_since"]) {
      expect(claim).toContain("o.occurred_at >= " + param + " and o.created_at >= " + param);
    }
  });

  it("requires a consented click match and revalidates the same accepted deposit", () => {
    for (const id of ["gclid", "gbraid", "wbraid"]) {
      expect(claim).toContain("o.attribution->'" + id + "' = to_jsonb(b." + id + ")");
    }
    expect(claim).toContain("not o.is_test and not b.measurement_is_test");
    expect(claim).toContain("b.measurement_consent_withdrawn_at is null");
    expect(claim).toContain("o.consent->'advertising' = 'true'::jsonb");
    expect(claim).toContain("o.consent->>'withdrawn_at' is null");
    expect(claim).toContain("p.external_id = o.payment_external_id");
    expect(claim).toContain("p.created_at = o.occurred_at");
    expect(claim).toContain("public.booking_deposit_matches_agreement(p, o.created_at)");
    expect(claim).toContain("public.booking_deposit_measurement_eligible(o.id, p_deposit_since)");
  });

  it("quarantines stale sends and polls submitted receipts without another dispatch", () => {
    expect(claim).toContain("status = 'suppressed'");
    expect(claim).toContain("deposit_send_outcome_unknown");
    expect(claim).toContain("request_send_outcome_unknown");
    expect(claim).toContain("o.status in ('pending','failed') and o.attempts < 8");
    expect(claim).toContain("o.submitted_at is null and o.provider_acknowledgement is null");
    expect(claim).toContain("for update skip locked limit");
    expect(claim).toContain("case when due.status = 'submitted' then 'submitted' else 'sending' end");
  });

  it("limits both new RPCs to the service role", () => {
    for (const signature of [
      "booking_deposit_measurement_eligible(uuid,timestamptz)",
      "claim_booking_request_and_deposit_measurements(timestamptz,timestamptz,integer)",
    ]) {
      expect(claim).toContain("revoke all on function public." + signature + "\n  from public,anon,authenticated;");
      expect(claim).toContain("grant execute on function public." + signature + "\n  to service_role;");
    }
    expect(claim.match(/security definer\s+set search_path = public, pg_temp/gi)).toHaveLength(2);
  });
});
