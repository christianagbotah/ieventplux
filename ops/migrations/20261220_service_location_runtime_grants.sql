-- Apply as the table owner after the two additive location migrations.
-- Required psql variables: app_role and app_schema. Never grant ownership or
-- broad schema/table privileges. Re-running is safe.
GRANT SELECT, INSERT, UPDATE ON TABLE :"app_schema"."ServiceAreaRequest" TO :"app_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE :"app_schema"."ProviderServicePresence" TO :"app_role";
