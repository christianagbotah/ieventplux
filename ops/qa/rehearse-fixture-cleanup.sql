\set ON_ERROR_STOP on
-- Only a generated CI fixture database; this is never a staging cleanup command.
-- The transaction is always rolled back, even after all checks pass.
BEGIN;
DO $$ BEGIN
 IF current_user <> 'ieventplux_app' OR current_database() !~ '^ievx_fixture_ci_[0-9]+_[0-9]+$' THEN
  RAISE EXCEPTION 'Cleanup rehearsal requires disposable CI fixture database';
 END IF;
END $$;
-- Refuse any non-batch record referencing a fixture identifier, including
-- composite-key rows and non-FK identifier columns. Taxonomy is permanent.
DO $$ DECLARE t record; hit boolean; BEGIN
 FOR t IN SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name<>'Category' LOOP
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I AS r WHERE coalesce(to_jsonb(r)->>''id'','''') NOT LIKE ''qa27-%%'' AND EXISTS(SELECT 1 FROM jsonb_each_text(to_jsonb(r)) AS f(key,value) WHERE (key LIKE ''%%Id'' OR key IN (''createdBy'',''requestedBy'',''approvedBy'',''checkedInBy'',''decidedBy'')) AND value LIKE ''qa27-%%''))', t.table_name) INTO hit;
  IF hit THEN RAISE EXCEPTION 'QA_CLEANUP_CROSS_BOUNDARY_REFERENCE: %',t.table_name; END IF;
 END LOOP;
END $$;
-- Snapshot every nonfixture row, including composite IDs and permanent categories.
CREATE TEMP TABLE retained_rows(table_name text PRIMARY KEY, row_count bigint, digest text) ON COMMIT DROP;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' LOOP
  EXECUTE format('INSERT INTO retained_rows SELECT %L, count(*), md5(coalesce(string_agg(md5(to_jsonb(r)::text),'''' ORDER BY md5(to_jsonb(r)::text)),'''')) FROM public.%I r WHERE %L=''Category'' OR coalesce(to_jsonb(r)->>''id'','''') NOT LIKE ''qa27-%%''',t.table_name,t.table_name,t.table_name);
 END LOOP;
END $$;
-- This explicit allowlist mirrors the exact seed in reverse dependency order.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['TransportVehicle','ServiceProviderProfile','EventMeeting','EventSouvenirProduct','EventUpdate','AgendaItem','Notification','DirectMessage','DirectConversation','EventInterest','Follow','MarketplacePurchaseRequest','MarketplaceStockMovement','MarketplaceVariant','MarketplaceProduct','MarketplaceStore','CompetitionVote','CompetitionNominee','CompetitionCategory','EventCompetition','AudienceQuestion','LivePollVote','LivePollOption','LivePoll','EventContributor','Rsvp','Ticket','PaymentAttempt','OrderItem','Order','TicketType','Event','Venue','OrganizerVerification','Membership','Organization','User'] LOOP
  EXECUTE format('DELETE FROM public.%I WHERE id LIKE ''qa27-%%''',t);
 END LOOP;
END $$;
DO $$ DECLARE t record; n bigint; h text; leftover bigint; BEGIN
 FOR t IN SELECT * FROM retained_rows LOOP
  EXECUTE format('SELECT count(*), md5(coalesce(string_agg(md5(to_jsonb(r)::text),'''' ORDER BY md5(to_jsonb(r)::text)),'''')) FROM public.%I r WHERE %L=''Category'' OR coalesce(to_jsonb(r)->>''id'','''') NOT LIKE ''qa27-%%''',t.table_name,t.table_name) INTO n,h;
  IF n<>t.row_count OR h<>t.digest THEN RAISE EXCEPTION 'QA cleanup changed unrelated rows in %',t.table_name; END IF;
  IF t.table_name<>'Category' THEN
   EXECUTE format('SELECT count(*) FROM public.%I r WHERE to_jsonb(r)->>''id'' LIKE ''qa27-%%''',t.table_name) INTO leftover;
   IF leftover<>0 THEN RAISE EXCEPTION 'Unexpected leftover QA fixture records in %',t.table_name; END IF;
  END IF;
 END LOOP;
END $$;
SELECT 'QA_CLEANUP_REHEARSAL_PRESERVED_ALL_UNRELATED_ROWS' AS result;
ROLLBACK;
