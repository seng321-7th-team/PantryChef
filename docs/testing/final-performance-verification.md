# S4-25 — Formal NFR performance verification

Owner: Beyzanur Alpay · Reviewer: Emre Boz · [#300](https://github.com/seng321-7th-team/PantryChef/issues/300) · candidate 22 December 2026 18:00 TRT, review 23 December 18:00 TRT.

Historical application base for the initial smoke: [`864c62c4048f5a2191ac7d7aa2e06d008bdcff58`](https://github.com/seng321-7th-team/PantryChef/commit/864c62c4048f5a2191ac7d7aa2e06d008bdcff58), with QA files uncommitted at that time. Latest preparation was tested on local merge `9e87cc14301219e488cda3a64173a3cdf21ba27c` with develop [`5a22b8fcf7520c1732e62022e0d6718cfd80c714`](https://github.com/seng321-7th-team/PantryChef/commit/5a22b8fcf7520c1732e62022e0d6718cfd80c714). **Formal execution completed; NFR-01 PASS and NFR-02 PASS on the tested revision.** See [formal measurement evidence](#formal-measurement-evidence--21-december-2026). Final RC reconciliation and independent DevOps acceptance remain pending.

## Approved protocol and acceptance criteria

Sources: [Final QA plan](final-test-plan.md), [Q06 acceptance matrix](final-acceptance-matrix.md), [NFR-01/02](../non-functional-requirements.md), [approved scope decision register](../sprint4-scope-decision-register.md), [QA feasibility #265](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7780418558), [QA fixture capacity #300](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7780652751), [merged S4-11 fixture guide](../sprint4-demo-fixtures.md). PO, Technical Lead and DevOps previously confirmed the targets. The [operational protocol confirmation request](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7875790679) received [Emre’s DevOps confirmation](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7884479792) on 20 December 2026, 12:48 TRT. The [PO decision](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7770492118), [Technical Lead confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7765806911), [DevOps feasibility confirmation](https://github.com/seng321-7th-team/PantryChef/issues/265#issuecomment-7735920709) and merged [scope register PR #304](https://github.com/seng321-7th-team/PantryChef/pull/304) establish the formal protocol. The later operational confirmation from Emre supplies the implementation details, delegates the machine choice to QA and introduces no threshold changes. Burcu and Ayşe have not separately replied to the later coordination request; the recorded scope decisions and DevOps confirmation cover the unchanged run conditions, so this is not an additional prerequisite.

| AC | Implementation / required evidence | Current state |
| --- | --- | --- |
| AC1 | Confirm run host, effective pool, workload, phase boundary, default page and in-flight policy before formal execution. | PASS — approved scope and operational parameters recorded before the run. |
| AC2 | Real API/PostgreSQL, verified clean dedicated performance database and 540,000 g Tomato. | PASS — fresh isolated real stack with verified clean baseline. |
| AC3 | Separate warm-up and measurement; per-endpoint successful samples and p95. | PASS — 60/300 seconds; all three endpoint sample minima and p95 thresholds met. |
| AC4 | Attempt/error/timeout counts, post-run SQL and raw write-ledger reconciliation. | PASS — zero errors/timeouts and inventory violations; all 1,380 logical writes reconciled. |
| AC5 | Inadequate samples INCONCLUSIVE, agree a longer fixed window before rerun. | PASS — sufficient samples, no extended window needed; insufficient-sample rule remains applicable. |
| AC6 | Raw JSON, summary, before/after SQL, commands, SHA, environment and reviewed verdict. | Evidence complete and PASS on the tested revision; independent DevOps review pending. |

| Parameter | Approved target |
| --- | --- |
| Load | 20 constant VUs, one synchronous request then 1 second think time |
| Warm-up / measurement | 60 s / 300 s, uninterrupted fixture, no login included |
| Request mix | 40% GET `/v1/orders`, 40% GET `/v1/inventory`, 20% POST `/v1/orders` |
| Success samples | At least 200 measured successful requests per endpoint |
| Read latency / creation latency | Per-read p95 ≤2,000 ms; POST p95 ≤3,000 ms |
| Errors plus timeouts | ≤1% of measured attempts, counted once per attempt |
| Client timeout | 10 s |
| Integrity | Zero violations |

## Implementation and phase semantics

`tests/performance/nfr-workload.js` requires explicit `PERF_MODE=smoke` or `formal`, a unique `PERF_RUN_ID` (8–24 safe characters), the isolated fixture environment and loopback HTTP origin. Formal mode refuses to start without explicit `PERF_PROTOCOL_CONFIRMED=yes`, which may only be set after the recorded confirmations. Smoke is one VU/five iterations and cannot report a formal PASS. Never use CLI overrides that change the declared executor, VUs, duration, iterations, or thresholds.

One fixed-duration 360 s `constant-vus` scenario uses a repeating 2:2:1 endpoint pattern. A single monotonic executor-relative progress value classifies each request at its start into warm-up or measurement. Requests starting before 60 s are excluded from measurement even if they finish later; no new measurement request starts at or after the 360-second boundary. A 12 s graceful-stop interval allows the last started 10-second timeout plus processing/think time to finish. DevOps confirmed that the graceful-stop interval must be at least 10 s; the existing 12 s accommodates the 10 s request timeout and 1 s think time. A request started before the phase boundary remains in its starting phase. The agreed operational protocol is documented above. Record the actual achieved route mix and VUs per phase; never assume exactly 40/40/20 counts for a partially completed cycle.

Authentication uses Manager for both reads and Waiter for creation. Setup verifies token lifetime, API health/fixture counts, Tomato and reference ingredient stocks, 500 READY reference orders and the real Tomato Soup recipe (300 g, one line). Authentication/setup requests are tagged `setup` and never enter custom measured metrics. Both reads use explicit `page=1&size=20`, confirmed by DevOps. POST uses one portion with a unique key `s4perf-<run-id>-<VU>-<iteration>` (contract allows 8–64 characters), also stored as the order note, for independent DB correlation. No automatic retry is made during the primary measurement; unexpected responses, including insufficient stock and HTTP 503 SERVICE_UNAVAILABLE (even with Retry-After: 5), and 10-second timeouts are failures for the error budget. The committed-order reconciliation still includes a write whose client timed out or received an ambiguous response. Redirect following is disabled; only the expected HTTP status and validated body count as success. response.timings.duration is sending + waiting + receiving (including server pool wait), excluding DNS lookup, connection blocking, TCP and TLS establishment. The JSON summary reports custom p95 for validated successful responses only, per endpoint, with counts of attempts, successful, unexpected, timeout and incomplete separately. An endpoint with at least 200 successful samples exceeding its p95 target fails, as does an exceeded aggregate error budget. Inadequate samples or incomplete attempt evidence are inconclusive unless a known failure already requires FAIL. HTTP success and database integrity are evaluated independently. The API uses a single PostgreSQL pool with a maximum of 10 connections and a 5,000 ms connection timeout, configured in [create-kysely.ts](../../backend/src/database/create-kysely.ts). There is no configured statement_timeout; PostgreSQL 18.7 uses max_connections=100. DevOps confirmed that pool exhaustion beyond 5 s returns HTTP 503 SERVICE_UNAVAILABLE with Retry-After: 5.

## Dedicated fixture and execution

Provision a separate Compose project, for example `pantrychef-performance-300`, with private environment file, persistent `POSTGRES_DB=pantrychef_s4_performance`, unique ports (example WEB 19081, API 19080, DB 16433), generated credentials and signing key, `SEED_DEMO_DATA=false`, `VITE_ORDERS_MODE=http`. Do not touch any jury, E2E or shared/demo volumes. Confirm project labels, DB identity, safe isolated ports, and clean volumes or a verified initial snapshot. A prior workload requires a clean reset/snapshot; re-running the seed on used data is not a reset. The Compose file has a default project name of pantrychef, so every Compose invocation must explicitly use `-p pantrychef-performance-300 --env-file "$PERF_ENV_FILE"` (including start, logs, exec and cleanup). Use `docker compose -p pantrychef-performance-300 --env-file "$PERF_ENV_FILE" down -v` only after matching the dedicated project's exact `pgdata` and `secrets` labels and confirming its disposable database. Preserve all E2E, jury, smoke and shared environments. Follow the [merged README fixture instructions](../../README.md) using this explicit project and private env file. Verify initial snapshot before **every independent run** and never reset between warm-up and measurement.

```sh
# From the repository root; E2E/jury/shared project names are prohibited.
docker compose -p pantrychef-performance-300 --env-file "$PERF_ENV_FILE" up -d --build --wait
docker volume ls --filter label=com.docker.compose.project=pantrychef-performance-300
docker compose -p pantrychef-performance-300 --env-file "$PERF_ENV_FILE" exec -T db \
  psql -U pantrychef -d pantrychef_s4_performance -Atc 'select current_database(), version()'
# Load DATABASE_URL (dedicated loopback port), JWT_SECRET and DEMO_SEED_PASSWORD securely from the private file.
cd backend
npm ci --ignore-scripts
npm run build
FINAL_FIXTURE_ENV=performance FINAL_TOMATO_OPENING_STOCK=540000 node dist/seed/final-demo-seed.js
cd ..
```

The fixture provides 55 ingredients, 20 menu items, 500 READY reference orders, and 50,000 g of the separate reference ingredient after its 500 consumed reservations. The Tomato stock is untouched by the reference orders. The planned worst-case write volume at negligible response time is 20 × 360 × 20% = approximately 1,440 orders. At 300 g per portion, 432,000 g plus 25% margin gives 540,000 g or 1,800 portions. This is capacity planning; observed traffic may be lower. No stock adjustments, preparation or cancellation during the load run.

### Snapshot and smoke commands

Create a private evidence directory per invocation, set `RUN_ID` to a unique string, and keep it identical for k6 and both snapshots. Verify `violations=0` before starting. The SQL script asserts the database name and produces a single read-only JSON object with counts, all 55 ingredient/inventory rows, persisted logical keys/order IDs and violations. RESERVE movement balances must form the unique 300 g increment sequence up to the committed order count. The ordering is by reserved balance, since transaction timestamps may precede lock acquisition under concurrency. The post-run value must also be zero. Reconcile the movement-count delta with the count of committed workload orders.

```sh
docker compose -p pantrychef-performance-300 --env-file "$PERF_ENV_FILE" exec -T db \
  psql -X -qAt -U pantrychef -d pantrychef_s4_performance -v run_id="$RUN_ID" -v phase=baseline -f - \
  < tests/performance/inventory-invariants.sql > "$EVIDENCE_DIR/baseline.json"
# Validate the baseline JSON before invocation. Supply PERF_DEMO_PASSWORD securely via environment.
# Smoke only, using the dedicated Compose web namespace for verified loopback /v1 access:
docker run --rm --network container:pantrychef-performance-300-web-1 \
  --mount "type=bind,src=$PWD/tests/performance,dst=/scripts,readonly" \
  --mount "type=bind,src=$EVIDENCE_DIR,dst=/evidence" \
  -e PERF_DEMO_PASSWORD -e PERF_MODE=smoke -e PERF_RUN_ID="$RUN_ID" \
  -e PERF_BASE_URL=http://127.0.0.1 -e FINAL_FIXTURE_ENV=performance -e FINAL_TOMATO_OPENING_STOCK=540000 \
  -e PERF_SUMMARY_PATH=/evidence/summary.json \
  grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e \
  run --include-system-env-vars --out json=/evidence/raw.json /scripts/nfr-workload.js
# With shell errexit disabled for k6, capture its actual exit status immediately.
printf '%s\n' "$?" > "$EVIDENCE_DIR/exit-code"
# Once in-flight API transactions are quiescent, capture the read-only after snapshot:
docker compose -p pantrychef-performance-300 --env-file "$PERF_ENV_FILE" exec -T db \
  psql -X -qAt -U pantrychef -d pantrychef_s4_performance -v run_id="$RUN_ID" -v phase=after -f - \
  < tests/performance/inventory-invariants.sql > "$EVIDENCE_DIR/after.json"
```

Before a formal run, record the selected same-host k6 execution method, exact base URL, and resource limits using the formal execution record below. DevOps recommends the nginx web endpoint so the workload traverses the same /v1 proxy as the browser. If using host k6, set `PERF_BASE_URL=http://127.0.0.1:19081` (the example WEB_PORT), and write output directly to the private evidence directory. The container example uses `http://127.0.0.1` inside the isolated web container network namespace. Record the actual URL used in either case. If using the container runner above, change only `PERF_MODE=formal` and add `-e PERF_PROTOCOL_CONFIRMED=yes` **after** the written operational confirmation, fresh verified baseline and agreed environment record. Use the configured 360-second scenario, no overrides or retries. Ensure the private output directory is writable by the runner. The executed formal invocation is recorded in the formal measurement section below.

### Reconcile raw k6 write ledger and SQL (no additional writes)

After completion and quiescence, run the following local Node command. It correlates the unique logical key and persisted order ID across phases. A timed-out/unconfirmed POST may have committed; it remains unsuccessful in HTTP metrics even if its persisted order is found. An ordinary rejected 4xx with a persisted order, a successful response without the matching order, a persisted order without a recorded attempt, duplicate logical keys, incorrect movement deltas or SQL invariant violations are integrity failures. Missing outcomes or insufficient evidence produce INCONCLUSIVE unless there is an established failure. Replay after an ambiguous outcome is excluded from this primary workload and should not be used to change the measured dataset.

```sh
node --input-type=module - "$EVIDENCE_DIR/raw.json" "$EVIDENCE_DIR/baseline.json" "$EVIDENCE_DIR/after.json" "$EVIDENCE_DIR/summary.json" "$EVIDENCE_DIR/exit-code" <<'JS'
import { readFileSync } from 'node:fs';
function evaluate(raw, before, after, summary, exitCode) {
try {
if (!Array.isArray(raw) || !Array.isArray(after.persistedOrders) || !Array.isArray(before.inventorySnapshot) || !Array.isArray(after.inventorySnapshot) || ![before,after].every(s=>[s.counts?.created,s.counts?.total_orders,s.counts?.total_movements,s.violations].every(integer))) throw new Error('Incomplete SQL or raw evidence');
const attempts = new Map(), outcomes = new Map(), persisted = new Map();
const integrity = [], evidence = [], uncertainCommits = [];
for (const order of after.persistedOrders) {
  if (persisted.has(order.key)) integrity.push(`Duplicate persisted key ${order.key}`);
  persisted.set(order.key, order);
}
for (const row of raw) {
  if (row.type !== 'Point' || !['perf_post_attempt', 'perf_post_outcome'].includes(row.metric)) continue;
  const target = row.metric === 'perf_post_attempt' ? attempts : outcomes;
  const tags = row.data.tags;
  if (!tags.key || target.has(tags.key) || row.data.value !== 1) integrity.push(`Duplicate or invalid ${row.metric} marker`);
  target.set(tags.key, tags);
}
for (const [key, order] of persisted) if (!attempts.has(key)) integrity.push(`Unattempted persisted order ${order.orderId}`);
for (const [key, attempt] of attempts) {
  const outcome = outcomes.get(key), order = persisted.get(key);
  if (!outcome) { evidence.push(`Missing completion for ${key}`); if (order) uncertainCommits.push(key); continue; }
  if (attempt.phase !== outcome.phase) evidence.push(`Phase mismatch for ${key}`);
  if (outcome.outcome === 'success' && (!order || order.orderId !== outcome.order_id)) integrity.push(`Successful POST has no matching order ${key}`);
  if (outcome.outcome !== 'success' && order) {
    if (Number(outcome.http_status) >= 400 && Number(outcome.http_status) < 500) integrity.push(`Rejected 4xx committed ${key}`);
    else uncertainCommits.push(key);
  }
}
for (const key of outcomes.keys()) if (!attempts.has(key)) evidence.push(`Completion without attempt ${key}`);
const phaseNames = phases;
for (const phase of phaseNames) {
  const post = summary.phases[phase].orders_create;
  if ([...attempts.values()].filter(v => v.phase === phase).length !== post.attempts) evidence.push(`Attempt count mismatch ${phase}`);
  for (const [field, outcome] of [['successes','success'], ['unexpected','unexpected'], ['timeouts','timeout']]) {
    if ([...outcomes.values()].filter(v => v.phase === phase && v.outcome === outcome).length !== post[field]) evidence.push(`Outcome count mismatch ${phase}/${field}`);
  }
}
if (before.phase !== 'baseline' || after.phase !== 'after' || before.database !== 'pantrychef_s4_performance' || after.database !== before.database || before.runId !== summary.runId || after.runId !== summary.runId) evidence.push('Snapshot identity mismatch');
if (!integer(before.violations)||!integer(after.violations)) evidence.push('Invalid SQL violation count');
else if (before.violations || after.violations) integrity.push('SQL inventory/order invariants failed');
if (after.counts.created !== persisted.size || after.counts.total_orders - before.counts.total_orders !== persisted.size || after.counts.total_movements - before.counts.total_movements !== persisted.size) integrity.push('Order or movement delta mismatch');
const checked=validate(raw,summary,before,after,exitCode,evidence,integrity);
const verdict=summary.mode==='smoke'?'NOT RUN':integrity.length||checked.thresholdFailure?'FAIL':evidence.length?'INCONCLUSIVE':'PASS';
return {runId:summary.runId,mode:summary.mode,verdict,integrity,evidence,attemptedPosts:attempts.size,persistedOrders:persisted.size,uncertainCommits,...checked,execution:summary.execution,routeMix:Object.fromEntries(phases.map(p=>{const rows=Object.entries(summary.phases[p]),n=rows.reduce((s,[,v])=>s+v.attempts,0);return [p,Object.fromEntries(rows.map(([k,v])=>[k,n?100*v.attempts/n:null]))]}))};
} catch(error) {return {verdict:'INCONCLUSIVE',integrity:[],evidence:['Invalid or missing evidence: '+error.message]};}
}
const finite = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const integer = n => Number.isSafeInteger(n) && n >= 0;
const phases = ['warmup','measurement','smoke'];
const routes = ['orders_read','inventory_read','orders_create'];
function p95(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b), i=(sorted.length-1)*.95;
  return sorted[Math.floor(i)]+(sorted[Math.ceil(i)]-sorted[Math.floor(i)])*(i-Math.floor(i));
}
function validate(raw, summary, before, after, exitCode, evidence, integrity) {
  const metrics = new Map();
  for (const r of raw) {
    if (r.type !== 'Point') continue;
    const points = metrics.get(r.metric) ?? [];
    points.push(r.data); metrics.set(r.metric, points);
  }
  const get = name => metrics.get(name) ?? [];
  const id = p => p.tags.attempt_id;
  const identity = p => p.tags.run_id===summary.runId && /^(0|[1-9][0-9]*)$/.test(id(p)) && /^[1-9][0-9]*$/.test(p.tags.vu);
  const seen=new Set(), measured={}, starts={}, ends={}, vus={};
  let thresholdFailure=false;
  for(const phase of phases) {
    starts[phase]=[];ends[phase]=[];vus[phase]=new Set();
    for(const route of routes) {
      const prefix=phase+'_'+route, start=get(prefix+'_attempts');
      const outcome=new Map(), timings=new Map(), local=new Map();
      const counts={attempts:start.length,successes:0,unexpected:0,timeouts:0,incomplete:0,p95Ms:null};
      const previous=evidence.length;
      for(const p of start) {
        const elapsed=Number(p.tags.elapsed_ms), vu=Number(p.tags.vu);
        const active=Number(p.tags.active_vus);
        // The constant-VU executor starts workers individually. Allow only the initial 1 s of warm-up to observe 1–20 active VUs.
        const starting=phase==='warmup'&&elapsed<1000;
        const validActive=Number.isInteger(active)&&active>=1&&active<=20&&(starting||active===20);
        if(!identity(p)||p.value!==1||seen.has(id(p))||!p.tags.elapsed_ms||!finite(elapsed)||
           (summary.mode==='formal'&&(vu>20||!validActive||
             (phase==='warmup'?elapsed>=60000:phase==='measurement'?elapsed<60000||elapsed>=360000:true)))) evidence.push('Invalid attempt '+prefix);
        local.set(id(p),p);seen.add(id(p));starts[phase].push(elapsed);vus[phase].add(vu);
      }
      for(const field of ['successes','unexpected','timeouts']) for(const p of get(prefix+'_'+field)) {
        if(!identity(p)||p.value!==1||!local.has(id(p))||outcome.has(id(p))||p.tags.vu!==local.get(id(p))?.tags.vu) evidence.push('Invalid outcome '+prefix);
        outcome.set(id(p),field);counts[field]++;
      }
      for(const p of get(prefix+'_successful_latency_ms')) {
        if(!identity(p)||!finite(p.value)||timings.has(id(p))||outcome.get(id(p))!=='successes'||p.tags.vu!==local.get(id(p))?.tags.vu) evidence.push('Invalid latency '+prefix);
        timings.set(id(p),p.value);
      }
      const http=get('http_reqs').filter(p=>p.tags.phase===phase&&p.tags.endpoint===route);
      const completed=get('perf_iteration_complete_ms').filter(p=>p.tags.phase===phase&&p.tags.endpoint===route);
      for(const [key,p] of local) {
        const requests=http.filter(v=>id(v)===key), done=completed.filter(v=>id(v)===key);
        if(requests.length!==1||!identity(requests[0])||requests[0].value!==1||requests[0].tags.vu!==p.tags.vu||
          (outcome.get(key)==='successes'&&Number(requests[0].tags.status)!==(route==='orders_create'?201:200))) evidence.push('Invalid HTTP evidence '+prefix);
        if(done.length!==1||!identity(done[0])||done[0].tags.vu!==p.tags.vu||!finite(done[0].value)||
           done[0].value<Number(p.tags.elapsed_ms)||(summary.mode==='formal'&&done[0].value>360000.001)) evidence.push('Invalid completion '+prefix);
        else ends[phase].push(done[0].value);
        if(!outcome.has(key)) counts.incomplete++;
        if(outcome.get(key)==='successes'&&!timings.has(key)) evidence.push('Missing latency '+prefix);
        if(route==='orders_create') {
          const keyExpected='s4perf-'+summary.runId+'-'+p.tags.vu+'-'+key;
          for(const metric of ['perf_post_attempt','perf_post_outcome']) {
            const markers=get(metric).filter(v=>id(v)===key);
            if(markers.length!==1||!identity(markers[0])||markers[0].tags.key!==keyExpected||markers[0].tags.phase!==phase||markers[0].tags.vu!==p.tags.vu) evidence.push('Invalid POST identity');
            else if(metric==='perf_post_outcome'&&({success:'successes',unexpected:'unexpected',timeout:'timeouts'}[markers[0].tags.outcome]!==outcome.get(key))) evidence.push('POST outcome mismatch');
          }
        }
      }
      if(http.length!==local.size||completed.length!==local.size||counts.incomplete||
        counts.successes+counts.unexpected+counts.timeouts!==counts.attempts) evidence.push('Incomplete route '+prefix);
      counts.p95Ms=p95([...timings.values()]);
      const reported=summary.phases[phase][route];
      for(const field of ['attempts','successes','unexpected','timeouts','incomplete']) if(!integer(reported[field])||reported[field]!==counts[field]) evidence.push('Summary mismatch '+prefix);
      if(counts.p95Ms===null?reported.p95Ms!==null:!finite(reported.p95Ms)||Math.abs(reported.p95Ms-counts.p95Ms)>.000001) evidence.push('p95 mismatch '+prefix);
      if(phase==='measurement') {
        measured[route]=counts;
        if(evidence.length===previous&&counts.successes>=200&&counts.p95Ms>(route==='orders_create'?3000:2000)) thresholdFailure=true;
      }
    }
  }
  const maps=[before,after].map(s=>{
    const rows=new Map();
    for(const r of s.inventorySnapshot) {
      if(!r.id||rows.has(r.id)||r.present!==true||!['on_hand','reserved','available','active_reserved'].every(k=>finite(r[k]))) integrity.push('Invalid inventory row');
      rows.set(r.id,r);
    }
    if(rows.size!==55||s.inventorySnapshot.length!==55) integrity.push('Inventory cardinality mismatch');
    return rows;
  });
  for(const [key,row] of maps[0]) {
    const closing=maps[1].get(key);
    const keys=['id','name','unit','active','present'];
    if(key!==before.tomato.id)keys.push('on_hand','reserved','available','active_reserved');
    if(!closing||keys.some(k=>row[k]!==closing[k]))integrity.push('Unexpected inventory change '+key);
  }
  for(const key of maps[1].keys())if(!maps[0].has(key))integrity.push('Unexpected inventory row '+key);
  const initial=maps[0].get(before.tomato.id), final=maps[1].get(before.tomato.id);
  if(!initial||!final||initial.on_hand!==540000||initial.reserved!==0||initial.available!==540000||initial.active_reserved!==0||
    final.on_hand!==540000||final.reserved!==300*after.persistedOrders.length||final.active_reserved!==final.reserved||final.available!==540000-final.reserved) integrity.push('Tomato snapshot mismatch');
  const attempts=Object.values(measured).reduce((n,r)=>n+r.attempts,0);
  const errors=Object.values(measured).reduce((n,r)=>n+r.unexpected+r.timeouts,0);
  const errorRate=attempts?errors/attempts:null;
  if(summary.mode==='formal') {
    if(!finite(summary.execution?.testRunDurationMs)||summary.execution.testRunDurationMs<360000||
      vus.warmup.size!==20||vus.measurement.size!==20||Math.min(...starts.warmup)>1000||
      Math.min(...starts.measurement)>72000||Math.max(...starts.measurement)<348000||
      Math.max(...ends.measurement)<359999.999||starts.smoke.length) evidence.push('Incomplete 20-VU phased execution');
    if(!evidence.some(e=>/Invalid attempt|Invalid outcome|Incomplete route|Summary mismatch/.test(e))&&errorRate>.01)thresholdFailure=true;
    if(Object.values(measured).some(r=>r.successes<200))evidence.push('Insufficient per-endpoint successful samples');
  }
  if(exitCode!==0)evidence.push('Missing or unsuccessful k6 exit status');
  if(!['formal','smoke'].includes(summary.mode))evidence.push('Invalid mode');
  return {thresholdFailure,measured,errorRate,activeVus:Object.fromEntries(phases.map(p=>[p,vus[p].size]))};
}

const read=path=>JSON.parse(readFileSync(path,'utf8'));
if (!process.argv.includes('--self-test')) {
  let result;
  try {
    const [rawPath,beforePath,afterPath,summaryPath,exitPath]=process.argv.slice(2);
    const exit=readFileSync(exitPath,'utf8').trim();
    result=evaluate(readFileSync(rawPath,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line)),read(beforePath),read(afterPath),read(summaryPath),/^(0|[1-9][0-9]*)$/.test(exit)?Number(exit):null);
  } catch(error) {result={verdict:'INCONCLUSIVE',integrity:[],evidence:['Invalid or missing evidence: '+error.message]};}
  console.log(JSON.stringify(result,null,2));
  if(result.integrity.length||result.verdict==='FAIL')process.exitCode=1;
  else if(result.evidence.length||result.verdict==='INCONCLUSIVE')process.exitCode=2;
}

function synthetic() {
  const runId='synthetic01', raw=[], phaseData={}, persistedOrders=[];
  const point=(metric,value,tags)=>raw.push({type:'Point',metric,data:{value,tags}});
  let seq=0;
  for(const phase of phases) {
    phaseData[phase]={};
    for(const route of routes)phaseData[phase][route]={attempts:0,successes:0,unexpected:0,timeouts:0,incomplete:0,p95Ms:null};
    const n=phase==='warmup'?100:phase==='measurement'?1000:0;
    for(let i=0;i<n;i++) {
      const route=[routes[0],routes[1],routes[0],routes[1],routes[2]][i%5];
      const tags={run_id:runId,attempt_id:String(seq++),vu:String(i%20+1),phase,endpoint:route};
      const start=(phase==='warmup'?0:60000)+(phase==='warmup'?59000:299000)*i/(n-1);
      const latency=route==='orders_create'?3000:2000, prefix=phase+'_'+route;
      point(prefix+'_attempts',1,{...tags,active_vus:'20',elapsed_ms:String(start)});
      point(prefix+'_successes',1,tags);point(prefix+'_successful_latency_ms',latency,tags);
      point('http_reqs',1,{...tags,status:route==='orders_create'?'201':'200'});
      point('perf_iteration_complete_ms',Math.min(phase==='warmup'?60000:360000,start+1000),tags);
      const r=phaseData[phase][route];r.attempts++;r.successes++;r.p95Ms=latency;
      if(route==='orders_create') {
        const key='s4perf-'+runId+'-'+tags.vu+'-'+tags.attempt_id,orderId='order'+seq;
        point('perf_post_attempt',1,{...tags,key});point('perf_post_outcome',1,{...tags,key,outcome:'success',http_status:'201',order_id:orderId});
        persistedOrders.push({key,orderId,status:'PENDING'});
      }
    }
  }
  const inventorySnapshot=Array.from({length:55},(_,i)=>({id:String(i),name:i?'Ingredient '+i:'Tomato',unit:'g',active:true,present:true,on_hand:i?100:540000,reserved:0,available:i?100:540000,active_reserved:0}));
  const before={phase:'baseline',database:'pantrychef_s4_performance',runId,violations:0,counts:{created:0,total_orders:500,total_movements:1054},tomato:{id:'0'},inventorySnapshot};
  const after=structuredClone(before);after.phase='after';after.persistedOrders=persistedOrders;
  after.counts={created:persistedOrders.length,total_orders:500+persistedOrders.length,total_movements:1054+persistedOrders.length};
  Object.assign(after.inventorySnapshot[0],{reserved:300*persistedOrders.length,active_reserved:300*persistedOrders.length,available:540000-300*persistedOrders.length});
  return [raw,before,after,{mode:'formal',runId,phases:phaseData,execution:{testRunDurationMs:360000}},0];
}
function selfTest() {
  const readFailures=(f,n)=>{
    const selected=f[0].filter(p=>p.metric==='measurement_orders_read_successes').slice(0,n);
    const ids=new Set(selected.map(p=>p.data.tags.attempt_id));
    for(const p of selected)p.metric='measurement_orders_read_unexpected';
    f[0]=f[0].filter(p=>!(p.metric==='measurement_orders_read_successful_latency_ms'&&ids.has(p.data.tags.attempt_id)));
    for(const p of f[0])if(p.metric==='http_reqs'&&ids.has(p.data.tags.attempt_id))p.data.tags.status='500';
    f[3].phases.measurement.orders_read.successes-=n;f[3].phases.measurement.orders_read.unexpected+=n;
  };
  const cases=[
    ['exact sample and latency bounds','PASS',()=>{}],
    ['synthetic false PASS without raw execution','INCONCLUSIVE',f=>{f[0]=f[0].filter(p=>p.metric.startsWith('perf_post'));delete f[3].execution;}],
    ['nonzero exit','INCONCLUSIVE',f=>{f[4]=1;}],
    ['missing exit','INCONCLUSIVE',f=>{f[4]=null;}],
    ['short duration','INCONCLUSIVE',f=>{f[3].execution.testRunDurationMs=359999;}],
    ['wrong VUs during measurement','INCONCLUSIVE',f=>{f[0].find(p=>p.metric.startsWith('measurement_')&&p.metric.endsWith('_attempts')).data.tags.active_vus='1';}],
    ['initial warm-up VU activation','PASS',f=>{f[0].find(p=>p.metric==='warmup_orders_read_attempts').data.tags.active_vus='1';}],
    ['low VUs after initial warm-up activation','INCONCLUSIVE',f=>{f[0].find(p=>p.metric.startsWith('warmup_')&&p.metric.endsWith('_attempts')&&Number(p.data.tags.elapsed_ms)>=1000).data.tags.active_vus='19';}],
    ['too many VUs at start','INCONCLUSIVE',f=>{f[0].find(p=>p.metric==='warmup_orders_read_attempts').data.tags.active_vus='21';}],
    ['missing active VU evidence at start','INCONCLUSIVE',f=>{delete f[0].find(p=>p.metric==='warmup_orders_read_attempts').data.tags.active_vus;}],
    ['missing GET outcome','INCONCLUSIVE',f=>{f[0].splice(f[0].findIndex(p=>p.metric==='measurement_orders_read_successes'),1);}],
    ['non-Tomato mutation','FAIL',f=>{f[2].inventorySnapshot[1].on_hand++;}],
    ['missing row','FAIL',f=>{f[2].inventorySnapshot.pop();}],
    ['extra row','FAIL',f=>{f[2].inventorySnapshot.push({...f[2].inventorySnapshot[1],id:'extra'});}],
    ['SQL movement violation','FAIL',f=>{f[2].violations=1;}],
    ['p95 one ms over','FAIL',f=>{for(const p of f[0])if(p.metric==='measurement_orders_read_successful_latency_ms')p.data.value=2001;f[3].phases.measurement.orders_read.p95Ms=2001;}],
    ['error rate exactly 1%','PASS',f=>readFailures(f,10)],
    ['error rate 1.1%','FAIL',f=>readFailures(f,11)],
    ['redirect counted as successful','INCONCLUSIVE',f=>{f[0].find(p=>p.metric==='http_reqs').data.tags.status='302';}],
    ['199 POST successes, ambiguous commit','INCONCLUSIVE',f=>{
      const selected=f[0].find(p=>p.metric==='measurement_orders_create_successes');
      const id=selected.data.tags.attempt_id;selected.metric='measurement_orders_create_timeouts';
      f[0]=f[0].filter(p=>!(p.metric==='measurement_orders_create_successful_latency_ms'&&p.data.tags.attempt_id===id));
      for(const p of f[0])if(p.data.tags.attempt_id===id) {
        if(p.metric==='http_reqs')p.data.tags.status='0';
        if(p.metric==='perf_post_outcome')Object.assign(p.data.tags,{outcome:'timeout',http_status:'0',order_id:''});
      }
      f[3].phases.measurement.orders_create.successes--;f[3].phases.measurement.orders_create.timeouts++;
    }],
    ['invalid raw input','INCONCLUSIVE',f=>{f[0]=null;}],
  ];
  for(const [name,want,modify] of cases) {
    const f=synthetic();modify(f);const result=evaluate(...f);
    if(result.verdict!==want)throw new Error(name+': expected '+want+', got '+JSON.stringify(result));
    console.log('PASS '+name);
  }
}
if(process.argv.includes('--self-test'))selfTest();
JS
```

Run the embedded synthetic validation without contacting the API by extracting this code block with `awk '/^import \{ readFileSync \}/{p=1} /^JS$/{p=0} p' docs/testing/final-performance-verification.md | node --input-type=module - --self-test`. It checks exact p95 and sample boundaries, execution and raw evidence omissions, error budget, redirects, snapshot integrity and ambiguous POST outcomes. The final evaluator recomputes p95 from successful raw points, compares all counters and unique identities, and requires the original k6 exit code, measured scenario progress, and 20 distinct VU IDs in both phases. The [constant-VU executor schedules workers individually](https://github.com/grafana/k6/blob/master/lib/executor/constant_vus.go); an early request can observe fewer than 20 active VUs while the remaining workers are being activated. Allow valid active-VU counts of 1–20 only during the first 1,000 ms of warm-up (the existing start-evidence window). All later warm-up and measurement attempts must observe exactly 20 active VUs. Missing, invalid, excess or later insufficient VU evidence remains INCONCLUSIVE. No workload, phase duration, sample or latency thresholds change.

Retain all five files (raw, summary, baseline, after, exit-code), the reconciliation output, sanitized logs, command and run timestamp, software versions, resources, actual achieved VUs/mix and reported sample/error/latency figures. Known data-integrity violation is FAIL even when successful samples are insufficient. Before a longer measurement window, agree the new fixed duration and recalculate capacity; rerun only after clean preparation. Missing evidence or insufficient samples is INCONCLUSIVE. Smoke metrics are never compared with formal NFR thresholds.

## Environment observed during preparation

| Field | Value |
| --- | --- |
| Application SHA | `864c62c4048f5a2191ac7d7aa2e06d008bdcff58` (QA files uncommitted) |
| Host | macOS 26.6.2 (25G83), arm64, Apple M3 8 cores, 8 GB RAM |
| Docker / Compose | Engine 29.10.1; Compose v5.8.1 |
| Docker VM resources | 8 CPUs, 4,106,539,008 bytes RAM; API and DB containers have no explicit memory/CPU quota |
| Node | Host and API container 26.14.0; host npm 11.21.3 |
| PostgreSQL | 18.7; `max_connections=100`; dedicated DB `pantrychef_s4_performance` |
| API connection pool | Single pool, `POOL_MAX_CONNECTIONS=10`, `CONNECTION_TIMEOUT_MS=5000`; no configured statement_timeout. DevOps confirmed on #300. |
| k6 | v2.4.0 (dd9395906d), linux/arm64, pinned image digest above |
| Other local Compose workloads | Existing smoke and #299 E2E projects still present; formal host and resource isolation must be confirmed. No unrelated workload or volume was changed. |

### Formal execution condition record (required before starting)

Populate this record with actual values immediately before each independent formal invocation. The preparation values above are historical evidence; do not reuse them without checking the current environment.

| Field | Required run-specific evidence |
| --- | --- |
| Approval and run identity | PO, Technical Lead and DevOps confirmations, UTC/TRT timestamp and unique PERF_RUN_ID |
| Tested revision | Full application SHA, QA SHA, branch and clean/dirty state |
| Host | OS/version, CPU model and logical cores, RAM |
| Runtime versions | Node, PostgreSQL, k6 version/image digest, Docker Engine and Docker Compose versions |
| Docker Desktop VM | Actual CPU allocation and RAM allocation; API, web and DB container CPU/memory limits |
| Concurrent workload | List active Compose projects and any other material CPU/RAM/IO workload. Confirm sufficient resource isolation before formal execution; preserve other projects and volumes. |
| Actual target URL and route | Exact PERF_BASE_URL; nginx web port or isolated web namespace; record the observed route and chosen runner |
| Database and pool | PostgreSQL version, max_connections, one API pool (10 connections, 5 s connection timeout, no configured statement_timeout); record any deviations |
| Fixture baseline | Dedicated Compose project, persistent POSTGRES_DB, labeled volumes, clean reset/snapshot identity, 540000 g Tomato with zero reserved, 500 READY reference orders, 55 inventory rows, 20 menu items, zero violations from baseline.json |
| Command and evidence | Exact invocation (redact credentials), run-specific private evidence directory, raw JSON, summary, actual exit status, baseline/after snapshots and reconciliation |

Complete this record and verify the approved operating conditions before independent runs. The 21 December formal run record is below.

The dedicated performance database was prepared through the real fixture loader with 540,000 g Tomato and 500 READY reference orders; SQL proved 55 ingredients, 20 menu items, zero Tomato reservation/consumption from reference orders, untouched reference stock 50,000 g and 1001 reference movements. These fixture preparation values precede the formal execution recorded below.

## Local script validation — 20 December 2026

| Verification | Result | Scope |
| --- | --- | --- |
| `node --check` | PASS | JavaScript syntax |
| k6 `inspect` in smoke mode | PASS | One VU and five shared iterations |
| k6 `inspect` with unconfirmed formal mode | Correctly rejected (exit 107) | No formal execution started |
| Real-stack smoke 1 | 5/5 successful, zero errors/timeouts/interrupted iterations | Run `smoke20261220`; 2 order reads, 2 inventory reads, 1 POST |
| Real-stack smoke repeat | 5/5 successful, zero errors/timeouts/interrupted iterations | Run `smoke20261220b`; new clean dedicated fixture, same 2/2/1 pattern |
| Read-only SQL snapshot and write-ledger reconciliation | PASS in both smoke runs | Zero integrity/evidence discrepancies, one distinct attempted/persisted POST in each, no uncertain commits |
| Formal NFR-01/02 measurement | NOT RUN | Awaiting operational protocol confirmation |

The two smoke invocations ran independently with one VU, five requests each; they do not supply the formal samples. Before each, Tomato was 540000/0/540000 (on-hand/reserved/available), 500 reference orders remained READY and 1054 stock movements existed. After each, there were 501 total orders (one workload PENDING), one workload ACTIVE reservation, Tomato 540000/300/539700, and 1055 stock movements. The 500 reference orders and reference ingredient 50000/0/50000 were unchanged. Both SQL snapshots returned zero violations; matched raw POST key, HTTP 201 and persisted order ID. Warm-up/measurement sample counts remain zero and the smoke summary's final verdict is NOT RUN. No formal latency or error-rate verdict is inferred from these results.

Private local evidence: `/private/tmp/pantrychef-performance-300-evidence/` and its `repeat/` subdirectory contain `baseline.json`, `after-smoke.json`, `raw-smoke.json`, `summary-smoke.json`, `reconciliation.json`, and `smoke.log`. The guard and inspect logs are retained at `/private/tmp/pantrychef-performance-300-formal-guard.log` and `/private/tmp/pantrychef-performance-300-inspect.log`. Preserve these independently of formal execution, and redact sensitive values before publication. The currently prepared database contains smoke-created state, so a clean reset or verified pre-workload snapshot is mandatory before the next independent invocation. Only the labelled `pantrychef-performance-300` project volumes were reset; the E2E and historical demo projects were preserved.

### Hardened preflight repeat — 20 December 2026

| Check | Observed result |
| --- | --- |
| Synthetic verdict cases | 17/17 PASS (including false-PASS evidence omissions, 199 POST samples, exact latency and error budget boundaries) |
| JavaScript syntax | PASS |
| Isolated smoke `smoke20261220c` | 5/5 successful, 2/2/1 endpoint mix, exit 0, no incomplete requests |
| Read-only SQL and raw reconciliation | Zero violations, zero evidence gaps; 55 before/after inventory rows, 54 unchanged non-Tomato rows |
| Formal measurement | NOT RUN / HOLD |

This independently reset fixture used the same application SHA and pinned k6 environment. Tomato changed from 540000/0/540000 to 540000/300/539700; orders 500→501 and movements 1054→1055, with the one committed POST matched to its unique key. The 500 READY reference orders and reference ingredient were preserved. The raw run took 5549.43 ms including setup; no warm-up or measurement samples were collected. Evidence is retained separately in `/private/tmp/pantrychef-performance-300-evidence/preflight-final/` (baseline, after, raw, summary, exit code, log and reconciliation). Earlier smoke archives remain intact. The [DevOps confirmation](https://github.com/seng321-7th-team/PantryChef/issues/300#issuecomment-7884479792) is recorded above; Burcu and Ayşe’s operational replies remain pending.

### Operational confirmation and VU-evidence follow-up — 20 December 2026

DevOps confirmation recorded. The formal evidence evaluator now accepts a transient 1–20 active-VU observation only during the first 1,000 ms of warm-up, preserves exactly 20 active VUs for all later attempts and requires all 20 VU IDs in both phases. The original 17 synthetic checks passed again (the wrong-VU case now checks measurement); four focused startup checks also passed, **21/21 total**. Reconciliation of the archived 5/5 smoke run `smoke20261220c` returned zero integrity/evidence discrepancies and formal verdict NOT RUN. No new HTTP workload or formal run was performed. Burcu and Ayşe’s confirmations, actual run-condition record and clean performance fixture remain pending.

### Latest develop reconciliation and smoke — 20 December 2026

A conflict-free normal merge of develop `5a22b8fcf7520c1732e62022e0d6718cfd80c714` and prior PR #331 head `6e3f3db84ccf277652472151cad56086b0167ced` produced local tested HEAD `9e87cc14301219e488cda3a64173a3cdf21ba27c`. The prior preparation commit and both performance scripts were preserved byte-for-byte. This record is a documentation-only working-tree change after testing. The PR remains draft at its preceding remote revision until publication.

Compatibility review: [#323](https://github.com/seng321-7th-team/PantryChef/pull/323) adds JSON Content-Type checking and validator alignment; the workload already sends JSON, a valid order note and one portion, and explicit read pagination. No fixture-loader, inventory-schema, pool or Compose configuration change was found in the merged range. [#332](https://github.com/seng321-7th-team/PantryChef/pull/332) changes frontend UUID creation; k6 retains its unique logical key generation. #315 adds integration reporting, #329 records the gate policy and #328 adds browser tests. None changes the approved performance protocol. The single pool still has max 10 connections and 5,000 ms connection timeout; source review confirms the 503/Retry-After 5 behavior and the workload counts 503 toward its error budget. Pool exhaustion was not deliberately induced.

| Check | Observed result |
| --- | --- |
| JavaScript syntax (Node `--input-type=module --check`) | PASS |
| k6 smoke inspection | PASS — shared iterations, 1 VU, 5 iterations, 40 s max |
| Embedded synthetic validator | 21/21 PASS |
| Rebuilt API/web images and Compose health | PASS |
| Host lockfile install and backend build | PASS |
| Fresh performance fixture loader | PASS — 55 ingredients, 20 menu items, 500 READY reference orders |
| Isolated smoke `recon20261220` | 5/5 successful (2 order reads, 2 inventory reads, 1 create); exit 0; 0 unexpected, timeout or incomplete |
| Before/after inventory SQL and raw write reconciliation | PASS — zero integrity and evidence discrepancies |
| Formal execution / NFR-01 / NFR-02 | HOLD / NOT RUN / NOT RUN |

The previous 5/5 smoke and 21/21 synthetic results are retained as historical evidence. The new smoke used the pinned k6 v2.4.0 image and its configured smoke scenario only. The execution duration was 5,687.65 ms including setup; there were zero warm-up and measurement requests. No measured NFR latency or throughput verdict is inferred.

| Invariant | Before | After |
| --- | ---: | ---: |
| Tomato on hand (g) | 540,000 | 540,000 |
| Tomato reserved (g) | 0 | 300 |
| Tomato available (g) | 540,000 | 539,700 |
| Total orders | 500 | 501 |
| READY reference orders | 500 | 500 |
| Stock movements | 1,054 | 1,055 |
| Inventory rows | 55 | 55 |
| SQL violations | 0 | 0 |

All 54 non-Tomato snapshot rows were identical, including reference stock (50,000 g on hand, zero reserved). All 500 reference reservations were consumed against the separate reference ingredient; no Tomato reservations or movements originated from reference orders. One unique workload key matched one HTTP 201, persisted PENDING order, active reservation of 300 g, RESERVE movement, and COMPLETED idempotency record. No duplicate or orphan key, ambiguous write, or mismatched response was observed. The raw evaluator returned formal verdict NOT RUN with no integrity/evidence gaps.

Actual smoke environment: macOS 26.6.2 arm64, Apple M3 8 cores / 8 GB RAM, Docker Engine 29.10.1, Compose v5.8.1, Docker Desktop VM 8 CPUs / 4,106,539,008 bytes RAM, host/API Node 26.14.0, npm 11.21.3, PostgreSQL 18.7 on aarch64 and pinned k6 v2.4.0 (dd9395906d). PostgreSQL reported max_connections=100 and statement_timeout=0; API/web/DB no explicit CPU or memory limits. A new project `pantrychef-performance-300-recon` used its dedicated private environment file, `pantrychef_s4_performance`, two freshly created project-labelled volumes, WEB 29081, API 29080 and DB 26433. k6 reached nginx at `http://127.0.0.1` inside this project's web network namespace. The older performance, E2E, smoke and #298 projects were preserved. This short smoke was performed while other projects were running, so it provides no formal host-isolation evidence. Only the new project was stopped after completion; its retained volumes contain smoke-mutated data and require a verified reset before another independent run.

Author-local evidence: `/private/tmp/pantrychef-300-reconciliation-20261220.kjxIys/` contains `synthetic.log`, `k6-inspect-smoke.json`, `fixture-seed.log`, `db-config.txt`, `baseline.json`, `after.json`, `raw.json`, `summary.json`, `exit-code`, `smoke.log`, `reconciliation.json` and `container-resources.txt`. Keep the private `isolated.env` and any credentials out of shared artifacts. Historical evidence directories were preserved. An initial k6 inspect lacked the system-env flag and was corrected before any HTTP execution; the initial Compose build was blocked by the host Buildx activity-directory write restriction and succeeded using a private temporary BUILDX_CONFIG.

At the time of this preparation record, the formal run had not been started. The later execution below resolves measurement and evidence publication; independent DevOps review and Final RC reconciliation remain pending.

## Formal measurement evidence — 21 December 2026

**Formal run: PASS on tested revision. NFR-01 read latency: PASS. NFR-02 order creation latency, error budget and inventory integrity: PASS.** This is a measured pre-RC result; Final RC equivalence and independent DevOps review remain required. A future RC with materially different application, schema, fixture or runtime conditions must be reconciled and affected checks repeated.

### Run conditions and provenance

| Field | Actual recorded value |
| --- | --- |
| Approval and identity | PO, Technical Lead and DevOps protocol approvals in #265; DevOps operational confirmation in #300; QA owner authorized execution on 21 December. No further numerical or operational changes. Run ID `formal20261221a`. |
| Time | 21 December 2026, 22:10:31–22:16:33 TRT (19:10:31–19:16:33 UTC); k6 duration 360,799.657 ms including setup/completion. |
| Tested revision | Application and QA SHA [313ae8efc64cdcd4ead9ce718e83ec10608a3741](https://github.com/seng321-7th-team/PantryChef/commit/313ae8efc64cdcd4ead9ce718e83ec10608a3741), branch `feature/300-nfr-performance`; built from a clean git archive excluding unrelated untracked worktree files, which were preserved. |
| Develop comparison | Current develop at preparation [a09b74b82fbae6f6446b6cc5b058024ab6cf32dc](https://github.com/seng321-7th-team/PantryChef/commit/a09b74b82fbae6f6446b6cc5b058024ab6cf32dc). Compared backend/frontend/API/Compose paths; only three new integration test files differ, no application/fixture/runtime differences. |
| Host | macOS 26.6.2 (25G83), arm64; Apple M3 8 cores (4 performance, 4 efficiency), 8 GB RAM. |
| Software | Docker Engine 29.10.1, Compose v5.8.1, Node 26.14.0 host/API, npm 11.21.3, PostgreSQL 18.7 (Debian 18.7-1.pgdg13+5, aarch64); k6 v2.4.0 (dd9395906d), linux/arm64, pinned image digest above. |
| Docker VM and limits | 8 CPUs, 4,106,539,008 bytes RAM; no explicit CPU/memory quota for API, web, DB or k6. |
| Concurrent workload | Existing smoke, E2E, older performance and #298 database containers stayed running untouched. No parallel workload was initiated by QA. Docker resource snapshots record low background usage/health checks, including occasional API CPU bursts; host-wide exclusivity was not established. Host process sampling via top was denied by macOS. |
| Target and routing | `http://127.0.0.1` in the dedicated web container namespace, nginx proxy to real API /v1. Same physical machine and Docker Desktop VM. |
| Database and pool | Fresh dedicated `pantrychef-performance-300-formal` project, private env file, isolated `pantrychef_s4_performance` database; unique labeled pgdata/secrets volumes; WEB 29081, API 29080, PostgreSQL 26433. Pool 10, connection timeout 5,000 ms; measured max_connections=100, statement_timeout=0. |
| Protocol | 20 constant VUs, 60 s warm-up, 300 s measurement, 1 s think time, 10 s request timeout, 12 s graceful stop, 40/40/20 route mix; no overrides, no retries, no reset between phases. Both phases observed all 20 VU IDs. |
| Baseline | 540,000 g Tomato on-hand/available and zero reserved; 500 READY reference orders using separate reference ingredient; 55 inventory rows, 20 menu items, 1,054 movements, zero invariant violations. |

The prior Compose build attempt hit a host Buildx activity-directory write restriction before starting any containers; a private temporary BUILDX_CONFIG resolved it. The formal run was launched once after the fresh stack, fixture and baseline checks succeeded. k6 returned exit code 0 with 6,900 completed and zero interrupted iterations. The post-run SQL and raw evaluator each returned exit code 0. Only the new formal Compose project was stopped after evidence collection; its volumes are retained and must be reset or replaced before another independent run. All other stacks, volumes, historical evidence and branches were preserved.

### Measured endpoint results

Only requests starting within the 300-second measurement window are counted. All reported p95 values are for successful samples, using the response duration defined above. Login/setup and warm-up are excluded.

| Endpoint | Attempts | Successful | p95 | Target | Unexpected / timeouts / incomplete | Verdict |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| GET /v1/orders | 2,296 | 2,296 | 98.798 ms | ≤2,000 ms | 0 / 0 / 0 | PASS |
| GET /v1/inventory | 2,296 | 2,296 | 92.811 ms | ≤2,000 ms | 0 / 0 / 0 | PASS |
| POST /v1/orders | 1,148 | 1,148 | 124.233 ms | ≤3,000 ms | 0 / 0 / 0 | PASS |
| Total | 5,740 | 5,740 | — | ≥200 successes per endpoint | 0 / 0 / 0 | PASS |

Aggregate error/timeout rate: 0/5,740 = **0.00%** (≤1%). Per-endpoint error rates are also 0.00%. Achieved measured mix: 40% / 40% / 20%, 19.13 attempted requests/s. Warm-up separately recorded 464 order reads, 464 inventory reads and 232 order creations (1,160 successful requests, zero failures); its p95 values were 103.561, 89.261 and 124.753 ms respectively. The successful sample minima were exceeded for every endpoint; no longer window or rerun is required.

### Inventory and write reconciliation

| Check | Before | After | Verdict |
| --- | ---: | ---: | --- |
| Tomato on-hand (g) | 540,000 | 540,000 | PASS |
| Tomato reserved (g) | 0 | 414,000 | PASS |
| Tomato available (g) | 540,000 | 126,000 | PASS |
| All orders | 500 | 1,880 | PASS |
| Stock movements | 1,054 | 2,434 | PASS |
| Preserved READY references | 500 | 500 | PASS |
| All inventory rows | 55 | 55 | PASS |
| SQL invariant violations | 0 | 0 | PASS |

All 1,380 POST attempts across both phases (232 warm-up + 1,148 measured) matched exactly 1,380 persisted unique PENDING orders, reservations and RESERVE movements, each requiring 300 g. There were no ambiguous commits, duplicate or orphan keys, invalid reservation/movement sequences or reference Tomato consumption. The 54 other inventory rows were unchanged, including the separate reference ingredient (50,000 g on-hand, zero reserved). The raw evaluator found zero integrity discrepancies and zero evidence discrepancies; the standalone k6 summary's provisional SQL-pending verdict was resolved by this evaluator to PASS. No test-phase stock shortage occurred.

### Published execution evidence and reproduction

[Download the verified formal evidence archive](evidence/s4-25-formal20261221a.tar.gz) (approximately 1.6 MiB). This includes full raw k6 JSON, summary, both SQL snapshots, reconciliation JSON, actual exit codes, timestamps, run conditions, host/resource records and execution log. The archive excludes the private env file, credentials and Docker build context. A scan of the selected files against actual configured secrets, JWT patterns and credential-bearing PostgreSQL URLs passed. Original author-local evidence is retained under `/private/tmp/pantrychef-300-formal-20261221.Zb8p9E/`.

- Archive SHA-256: `c371cea836c7f484f9e591f8d7d6d527e7d84d3d1d68b42fa5103d7b437d973b`
- Raw JSON SHA-256: `45c5174324cb0d3c181b9e5e3ec05d33a641b59c8ca7cacf604523e7449fb681`
- Reconciliation JSON SHA-256: `ccb0d37feea2e6d127e7bc0225bd076a8224d3b34c0fdb8c6796918c55d49242`.

Reproduce with the dedicated fixture and commands above, selecting the recorded formal mode, `PERF_PROTOCOL_CONFIRMED=yes`, unique run ID, fresh project and clean snapshot. The existing evaluator can reconcile the archived raw and SQL files without generating traffic. The historical 21/21 validator and 5/5 smoke results remain separate preparation evidence; no smoke or synthetic tests were rerun to produce these formal results.

All six #300 criteria have formal evidence within this run's conditions; its Definition of Done still requires independent DevOps review of the protocol, scripts and measured evidence. No Final release acceptance is claimed.
