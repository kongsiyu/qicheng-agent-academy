# Local coordinator

Node.js 24, standard library only. From the repository root:

```sh
node harness/server/cli.cjs \
  --port 8830 \
  --data-dir /absolute/path/outside-the-repository/academy-coordinator-state \
  --static-root /absolute/path/to/qicheng-agent-academy
```

Open `http://127.0.0.1:8830/`. The default host is loopback. `--origin` may be repeated for additional exact frontend origins; the local cohost origin is allowed automatically. There is no wildcard CORS. The browser needs its HttpOnly learner cookie and `X-Academy-CSRF` for mutations. Device routes use the confirmed device's bearer token.

## Client-owned local bridge

The plugin can host this same coordinator without a cloud service:

```js
const server = createServer({
  dataDir: '/absolute/private/academy-local/server',
  origins: ['https://learn.weavcloud.com'],
  localBridge: { deviceId, deviceToken, publicKeyJwk, fingerprint, name },
  getCourse: Courses.getCourse,
  listCourses: Courses.listCourses,
})
await server.coordinator.ready
server.listen(8830, '127.0.0.1')
```

Use a new private data directory. Local mode persists one local owner and the client's confirmed public identity, with the device bearer stored only as a hash. It refuses a pre-existing remote-pilot directory, a changed device identity/token or opening local state in remote mode. The plugin supplies and retains its own bearer; no device credential is returned to the webpage.

The listener and HTTP Host must both be exactly `127.0.0.1:<actual port>`. Configured origins are exact and mandatory, including each localhost variation that should be supported. `GET /academy/v1/bootstrap` needs an allowed `Origin` and returns the usual course data plus `{mode:'local',bridgeId,bridgeToken,tokenExpiresAt,devices:[confirmedDevice]}`. Every other browser API request, including artifact downloads, needs that same `Origin` and `X-Academy-Bridge` header. Cookies and CSRF do not authenticate local requests; the compatibility `csrfToken` field is not used. Pairing-code endpoints are disabled. Internal device calls retain their bearer authentication.

Bridge tokens last 15 minutes by default, stay only in process memory, and are bound to the requesting origin. They are not placed in URLs or cookies. Bootstrap can issue a new token without changing run, grant, session or historical results. A restart invalidates old browser transport tokens while keeping the same bridge ID, owner, device and archived course history. Another browser on this computer can bootstrap to that same local history without sharing localStorage. The optional `bridgeTokenMs` setting accepts 100 ms to one hour for controlled hosts/tests.

Cross-origin `OPTIONS` permits `X-Academy-Bridge`. Approved legacy private-network probes receive their allow header, but this is not evidence that a real browser granted Local Network Access. Browser connection permissions, user gestures and errors remain the webpage's responsibility; no redirect or cookie fallback is used.

Run both modes' checks with `node --test tests/harness-local-bridge.test.cjs tests/harness-server.test.cjs`. Local tests use real no-cookie HTTP requests carrying an HTTPS Origin, real RSA/AES envelopes, actual archive bytes, restart, renew and cancellation. They do not execute a Harness process or assert that browser LNA prompts were tested.

## Anonymous remote pilot

Each data directory owns a persisted random cookie namespace. The HttpOnly, SameSite cookie lasts one year and is refreshed by bootstrap, so closing the browser does not intentionally erase the learner space. Multiple coordinators on the same host keep separate cookie names. Valid original `academy_learner` pilot cookies migrate to that directory's namespace without creating a new learner. This remains anonymous access in the same browser: another browser or deleted/expired site cookies have no account-based recovery. Keep the private coordinator data directory; browser learning backups do not contain these server records.

For an HTTPS reverse proxy, keep the Node service on loopback, configure its exact public origin with `--origin https://course.example`, and pass `--secure-cookies` (or `createServer({secureCookies:true,...})`). This explicitly adds the `Secure` attribute even though the proxy-to-Node connection is plain HTTP. Forwarded headers are not trusted to enable it. Leave that flag off for the ordinary local HTTP pilot.

The data directory must be outside both the course repository and static root. State and archived files use mode `0600`, directories use `0700`. State replacement is atomic; archive files are written and hashed before a result revision is published. Artifacts are always authenticated attachment downloads, including HTML. Model settings are accepted only as the protocol's encrypted envelope; the coordinator never decrypts it. API errors do not echo request bodies.

For component tests or another local launcher:

```js
const { createServer } = require('./harness/server/index.cjs')
const server = createServer({
  dataDir: '/absolute/private/coordinator-state',
  staticRoot: '/absolute/path/to/qicheng-agent-academy',
})
server.listen(8830, '127.0.0.1')
// server.close(callback) closes HTTP; server.coordinator.idle() waits for disk work.
```

The default course ID is `personal-site-delivery`. Canonical course content comes from `harness-course.js`; the optional `getCourse` and `courseIds` constructor settings allow isolated HTTP contract fixtures. They do not let request bodies replace course instructions.

`run.id` is the browser-minted UUID. Claim returns `{run,course,envelope,materials,leaseToken,leaseExpiresAt}`. Default leases last 60 seconds. Heartbeat returns `{run,leaseExpiresAt,cancelRequested,authorizationChanged,authorizationExpired}` and the current `envelope` when authorization changed. Refresh with the same `claimId` to obtain the new envelope without starting a second actor. Session/workspace mappings survive lease renewal, authorization renewal, and restart.

`GET /runs/:id` returns `{run,result}`. A result includes a revision, declared checks, and artifact identities `{id,path,mime,sha256,size,url}`. Submitted checks remain declarations pending review. `awaiting_review` does not mean learner acceptance or mastery and does not release the active actor's lease: that client may continue the same authorized conversation and archive later revisions. Unclaimed task polling still excludes that state. A fresh Web grant queues the same run again without replacing a live lease; only the original claim ID may refresh that lease. A cancellation request does not claim to undo external actions.

Run coordinator checks with:

```sh
node --test tests/harness-server.test.cjs
```

These checks use real HTTP, RSA/AES envelopes, private file writes, restarts, concurrent claims, and a real filesystem commit failure. Protocol fixture acknowledgments do not prove that a separate Harness client started or completed a course; client startup and actual model/tool execution require their own verification.
