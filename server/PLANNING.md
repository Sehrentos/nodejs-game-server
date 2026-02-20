Progress update: plan recorded as a TODO list (9 items). Next I'll outline the detailed optimization plan focused on websocket handling, workers, and scaling.

Plan (high-level, no code changes yet):

Goal: increase concurrent players, messages/sec, and resilience while keeping behavior consistent.

1. Analysis & measurement
Inspect server.js, websocket/Packets.js, World.js, server/src/actions/*, and shared data models to find synchronous/CPU-bound work and hot paths.
Add lightweight profiling/tracing and create load tests (k6 or custom ws clients) to quantify baseline concurrency, latency, and CPU/memory.

2. WebSocket audit
Verify which library is used (ws, uWebSockets, or other) and how connections are accepted and routed.
Check per-connection processing: decoding/encoding, validation, and handler call stacks.
Identify any synchronous loops or blocking ops executed on message receipt (e.g., heavy world updates, database calls, long computations).
Ensure sockets use backpressure (check socket.bufferedAmount / writable checks) and proper heartbeat/ping/pong.

3. Message & protocol optimization
Move large/verbose JSON messages to compact/binary formats (MsgPack or Protobuf) for lower CPU and bandwidth.
Batch frequent small updates (player positions) and send delta updates at tuned tick rates.
Enable compression selectively for large payloads.
Add rate-limiting and per-connection quotas to protect event loop.

4. Offload CPU-bound work
Isolate heavy tasks (AI, pathfinding, world tick computations, large collision checks) to worker_threads or separate microservices.
Define clear worker APIs: messages in (tasks), results out (state diffs) and ownership of mutable state.
For multi-process scaling, use a job queue (Redis streams or BullMQ) or direct worker threads to avoid cross-process locks.

5. Scale WebSocket layer horizontally
Use Node.js cluster or multiple instances behind a load balancer.
Implement sticky sessions (cookie or hash-based) or use an external session store (Redis) + ephemeral handoff if necessary.
Use Redis Pub/Sub (or NATS) to propagate global events between worker/process instances (e.g., chat, world events) while keeping entity ownership local to a process.

6. Consider switching WebSocket server implementation
Evaluate uWebSockets.js for high-concurrency use cases (much higher throughput, lower overhead) versus ws. Prototype and measure.
If switching, keep protocol compatibility layer so client changes are minimized.

7. Robustness, backpressure & graceful handling
Enforce and monitor socket.readyState and writable stream backpressure; drop or buffer messages when client can't keep up.
Implement heartbeat/idle disconnect and exponential backoff reconnect guidance.
Add circuit-breakers around DB/external calls and avoid synchronous DB calls in message paths.

8. Observability, testing, and CI
Add metrics (Prometheus) for connections, message rates, latencies, queue lengths, worker utilization.
Add end-to-end load tests, unit tests for worker APIs, and canary deployment plan.

9. Rollout plan
Stage changes incrementally: profiling → worker offload → message optimization → cluster + pub/sub → uWebSockets if needed.
For each stage, run load tests and validate behavior; provide rollback steps.
Deliverables I'll produce if you want me to implement:

Concrete findings from code audit (list of hotspot functions).
Baseline load test scripts and results.
Patch introducing worker abstraction for identified CPU-bound tasks and example refactor (with tests).
Cluster/startup scripts and Redis pub/sub integration example.
Documentation updates and run/benchmark commands.
Do you want me to start step 1 (scan and list exact hotspots in server.js and related files) and run quick grep to locate websocket server code?

## Progress update — step 1 (repo scan) complete: I inspected the WebSocket entry points and key control paths.

Findings (high priority hotspots)

* WebSocket server: World.js creates a WebSocketServer and binds this.socket.on('connection', this.onConnection.bind(this)).
Connection path: World.onConnection does token verification, DB.account.loginToken, and createPlayerEntity (DB reads). These are async DB calls executed during handshake — potential connection-rate bottleneck.
* Per-player initialization: createPlayerEntity loads player rows and inventory from DB and constructs EntityControl — synchronous work before player becomes fully online.
* Global tick: World.updateTick calls onTick at UPDATE_TICK (60Hz). World.onTick iterates every map → every entity → calls entity.control.onTick(timestamp). This is O(total_entities) per tick and will not scale linearly.
* Per-entity work: EntityControl.onTick dispatches to heavy per-type handlers (onEntityUpdatePlayer, onEntityUpdateMonster, etc.) — these likely compute visibility, AI, damage, and send socket updates.
* Per-player timers: EntityControl creates two setIntervals per player (onSocketHeartbeat and periodic DB save). Thousands of intervals scale poorly and increase timer/CPU overhead.
* Broadcasts: World.broadcast and broadcastMap iterate all maps/entities and call socket.send directly for each open socket — no backpressure checks or batching.
* Message handling: EntityControl.onSocketMessage parses JSON synchronously for each message and routes to handlers; message max size is small (SOCKET_MESSAGE_MAX_SIZE = 250) but parsing cost still per-message.
* Backpressure & send safety: socket.send is used without checking socket.bufferedAmount or handling the send callback, risking memory growth when clients are slow.
* Client tracking: WebSocketServer is created with clientTracking: false — server relies on map entity lists for tracking sockets (OK but affects some ws utilities).
* Compression: perMessageDeflate is disabled; maxPayload left at default/commented.
* Heartbeat/ping: heartbeat exists (SOCKET_HEARTBEAT_INTERVAL), good, but no central metrics/limits.

Immediate implications

* CPU-bound per-tick loop + per-entity onTick will saturate single-threaded event loop under many entities/players.
* DB calls during connect/disconnect create bursts of blocking async I/O under connection churn.
* Unchecked socket.send usage and per-player intervals create memory/timer pressure.
* Global broadcast loops become O(n) work per message; needs area-of-interest filtering, batching, or pub/sub.

Next suggested actions (what I’ll do if you approve)

1. Scan per-type update handlers (server/src/events/onEntityUpdate*.js) to identify expensive computations, DOM-like traversal, or blocking sync loops. (next immediate step)
2. List all DB operations invoked in message paths and connect/disconnect to measure I/O hotspots.
3. Produce a concrete set of targeted fixes:
   * Offload CPU-heavy tasks to Worker Threads or separate services (AI, pathfinding, large map updates).
   * Reduce global tick granularity or partition tick ownership (shard maps across workers/processes).
   * Replace per-player intervals with central scheduler or coalesced timers.
   * Add backpressure checks and message queues per socket; use send callbacks.
   * Implement area-of-interest updates (already partially present) with batching/delta encoding; avoid iterating all players for broadcasts.
   * Introduce connection-rate limits and lightweight auth pre-checks before heavy DB operations.
   * Plan horizontal scaling: Node cluster/multiple processes + Redis Pub/Sub for cross-process events, sticky sessions or external session store.
   * Optional: benchmark ws vs uWebSockets.js to evaluate tradeoffs.

Shall I proceed to scan the per-type update handlers and DB calls now (step 1 continuation)?

## Progress update — scanned map update sender and database module.

Findings:

* sendMap.js:
   * Builds full map JSON and delta updates per player using inRangeOf filtering and getEntityDelta.
   * sendMapUpdate iterates visible entities and calls getEntityDelta which shallow-compares many fields and mutates per-entity delta objects — CPU per-entity per-tick.
   * sendMap() and sendMapUpdate() both JSON.stringify payloads per player; no batching across players.
   * Filtering uses inRangeOf(player, entity...) which runs per entity; complexity O(entities_in_map * players_in_map) across ticks.
* index.js:
   * Uses better-sqlite3 for fast read access on main thread and a Worker thread (write-worker.js) for writes — good pattern.
   * Reads (get/all) execute on main thread synchronously via better-sqlite3 prepare(...).get/.all but wrapped in async; still synchronous CPU in main thread.
   * Writes are queued to worker thread, reducing main-thread blocking for DB writes.
   * DB usage in connection flow (loginToken, player/inventory loads) uses reads that block main thread for those queries.

Next steps I will take (unless you want to redirect):
* Inspect EntityUtils.js (for inRangeOf and entity search costs) and AI.js (AI CPU cost).
* Produce a prioritized list of concrete low-risk refactors:
   * Replace per-player intervals with central scheduler.
   * Reduce per-tick per-entity workload by partitioning ticks and lowering tick frequency for non-player entities; batch JSON serialization.
   * Add per-socket send backpressure checks and a small per-socket outgoing queue.
   * Move expensive per-entity computations (delta diffs, range checks) to worker threads or shard maps/processes.
* Optionally prepare a small prototype: central scheduler + socket send-queue + backpressure handling.

Shall I inspect EntityUtils.js and AI.js now?

## Progress update — inspected range-check utilities and AI.

Key observations:
* inRangeOf and inRangeOfEntity use simple axis-aligned distance checks (cheap).
* findMapEntitiesInRadius is O(map.entities) and uses two range checks per entity; used extensively by AI and update handlers leading to repeated full-map scans.
* AI.onUpdate calls onIddleMovement and detectNearby, which both call findMapEntitiesInRadius. With many monsters, this can be expensive each tick.
* Main costs: repeated full-map entity scans per entity per tick, per-entity JSON serialization in sendMapUpdate, and per-player intervals.
Next I'll:
* Produce a prioritized list of specific changes (with tradeoffs and minimal invasive patches) to reduce per-tick cost and add backpressure/send-queue safety.
* Optionally implement a small prototype patch: replace per-player heartbeat/save intervals with a central scheduler and add socket send queue + bufferedAmount check in EntityControl.
   * Do you want me to implement that prototype now?

## Load tester script for websocket
First create loadtester account:
```bash
node tools/createAccount.js loadtester password loadtester@example.com
$env:SQLITE_FILE='app_data_test.db'; $env:WS_ALLOW_TEST_MODE='true'; node index.js
```

Next create token (prints token string):
```bash
cd .\server
node tools\setAuthToken.js loadtester
# copy the token printed to console
```

Run load tester script
Set URL + disable TLS verification and run:
```bash
$env:WS_URL='wss://127.0.0.1:443/'; $env:NODE_TLS_REJECT_UNAUTHORIZED='0'; node tools\load_test.js <TOKEN> 100 2
```
If your server is plain HTTP (no SSL), run:
```bash
$env:WS_URL='ws://127.0.0.1:3000/'; node tools\load_test.js <TOKEN> 100 2
```
