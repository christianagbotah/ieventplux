# iEventPlux display-only marketplace QA catalogue v2

Six fictional Ghanaian storefronts, twelve products, twenty-four variants, eighty-four original illustrated JPEGs. Every product has a seven-frame gallery (including alternate finish, detail, zoom and packaging compositions), four specifications, price in GHS pesewas and distinct inventory scenarios, including sold out and low stock. All records and images explicitly say DEMO/QA; no actual brands or photos. The artwork is illustrative, not product photography.

## Safeguards
- Reserved `qa-ievx-v1-catalog-v2-` IDs, suspended non-login fictional owners, unverified stores, no provider or payout credentials, no real sellers edited.
- The request service rejects purchases from this exact store namespace (including by QA users). Descriptions explicitly state display only; this is gallery and browse acceptance, not payment certification.
- Duplicate seed and mismatched database name fail transactionally. No query changes real records. No automated cleanup or blanket database reset.
- Commit static JPEGs, so a native Android image component can render them over HTTPS with no external service. The generator is reproducible with Python/Pillow; builds do not require Pillow.

## Rehearsal / operator-only load
CI runs this in a disposable database, checks every asset, and verifies duplicate and wrong-database refusal. Never load it into a real customer database or enable it by default in a deployment.
For the explicitly authorized existing public pilot only, first deploy the exact application guard and JPEG assets, confirm every URL returns 200 and image/jpeg, verify backup/restore and database identity, and check existing reserved IDs are absent. Use an app-role authenticated PostgreSQL session with the exact verified target:

```sh
psql -X -v ON_ERROR_STOP=1 -d "$VERIFIED_PILOT_DATABASE_URL" \
  -v expected_database="$VERIFIED_PILOT_DB_NAME" \
  -v qa_mode=public-pilot -v qa_origin=https://ieventplux.lightworldtech.com \
  -v qa_manifest="$(cat ops/qa/catalogue-v2.json)" -f ops/qa/load-catalogue-v2.sql
```

Keep credentials in the operator environment, never chat or Git. For isolated rehearsal set `qa_mode=isolated` and `qa_origin=https://qa.example.invalid`; the database name must begin with `ievx_fixture_ci_` or `ievx_qa_catalogue_`. The seed checks counts and ledger balances within the transaction, and the CI verifies that public viewing works but purchase creation returns HTTP 403.

After a pilot load, verify all 12 products through the public catalogue and six store-detail API responses, plus seven distinct HTTPS images on a physical Android device and web. Only remove after separately reviewed, scoped dependency inspection; never overwrite unrelated inventory.
