ALTER TABLE "lease_periods" DROP CONSTRAINT "lease_periods_collection_check";--> statement-breakpoint
ALTER TABLE "lease_periods" ADD CONSTRAINT "lease_periods_collection_check" CHECK (
    "lease_periods"."credit" >= 0 and ("lease_periods"."collection" is null or (
      "lease_periods"."paid_at" is not null and "lease_periods"."confirmed_at" is not null
      and "lease_periods"."collection" ?& array['lines', 'received', 'returned', 'retained', 'forwarded']
      and jsonb_typeof("lease_periods"."collection"->'lines') = 'array'
      and ("lease_periods"."collection"->>'returned')::numeric >= 0
      and ("lease_periods"."collection"->>'forwarded')::numeric >= 0
      and ("lease_periods"."collection"->>'retained')::numeric between 0 and 10000
      and (not ("lease_periods"."collection" ? 'waived') or (
        jsonb_typeof("lease_periods"."collection"->'waived') = 'number'
        and ("lease_periods"."collection"->>'waived')::numeric between 1 and 999
        and ("lease_periods"."collection"->>'received')::numeric > 0
        and ("lease_periods"."collection"->>'returned')::numeric = 0
        and ("lease_periods"."collection"->>'forwarded')::numeric = 0
        and ("lease_periods"."collection"->>'retained')::numeric = 0
      ))
      and ("lease_periods"."collection"->>'received')::numeric + "lease_periods"."credit" + "lease_periods"."deposit_used"
        + coalesce(("lease_periods"."collection"->>'waived')::numeric, 0)
        = "lease_periods"."total" + ("lease_periods"."collection"->>'forwarded')::numeric + ("lease_periods"."collection"->>'retained')::numeric
    ))
  );