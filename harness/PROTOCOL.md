# Academy Harness pilot contract · v1

This is the implementation contract for one pilot course. The browser owns learner model configuration; the coordinator persists ciphertext only. Default servers bind to loopback. Existing browser learning records are preserved.

API prefix: `/academy/v1`. JSON protocol id: `qicheng-harness/1`.

Browser authentication uses an HttpOnly learner session cookie from `GET /bootstrap`. The bootstrap response is `{protocol,learnerId,csrfToken,courses:[{id,version,title}],limits}`. Mutations include `X-Academy-CSRF: <csrfToken>`. Only configured exact frontend origins are accepted. No wildcard CORS or origin reflection. Device authentication is `Authorization: Bearer <deviceToken>` and has no learner-wide authority beyond its confirmed pairing.

The anonymous learner cookie is persistent for one year and refreshed on every successful bootstrap. A random cookie namespace is persisted per coordinator data directory, so coordinators sharing a host do not overwrite each other's cookie. Valid original `academy_learner` pilot cookies migrate by matching their stored hash. Recovery remains conditional on the same browser retaining its cookie and the coordinator retaining its data directory; clearing cookies or switching browsers has no account-based recovery. For HTTPS reverse proxies, explicitly set `secureCookies:true` / `--secure-cookies`; arbitrary forwarded headers must not enable this setting.

- `POST /pairings {}` -> `{pairingId,code,expiresAt}`; one-time expiring pairing, owned by learner.
- `GET /pairings/:id` -> `{pairingId,status,pendingDevice?:{id,name,publicKeyJwk,fingerprint}}`; only owner can see it.
- `POST /devices/pair {code,name,publicKeyJwk,fingerprint}` -> `{deviceId,deviceToken,status:'pending'}`; not ready for tasks until browser confirms.
- `POST /pairings/:id/confirm {deviceId,fingerprint}` -> confirmed device; matching public key fingerprint required.
- `GET /devices` -> `{devices:[{id,name,status,publicKeyJwk,fingerprint,lastSeenAt}]}` owner scoped.
- `POST /runs {requestId,courseId,courseVersion,deviceId,goal,materials:[{path,content}],envelope}` -> `{run}`. requestId deduplicates starts. Run/grant ids are minted by browser with crypto.randomUUID and are included in authenticated envelope metadata. `envelope.metadata.runId` is the run identity; courseVersion must match the server-owned course. Metadata includes protocol,runId,courseId,courseVersion,deviceId,grantId,expiresAt,fingerprint. Server must reject plaintext model/key fields and expired/mismatched envelopes.
- `GET /runs` -> `{runs}` owner scoped. `GET /runs/:id` -> `{run}` plus owner-scoped current result projection.
- `POST /runs/:id/authorize {envelope}` -> renewed authorization for same course/device/run, resumes existing session mapping; does not clone a run.
- `POST /runs/:id/cancel {}` -> records requested cancellation; do not claim running external actions were rolled back.
- `GET /device/tasks` (device) -> `{tasks:[{run,course,envelope,materials}]}`; device only sees own confirmed tasks. Does not claim automatically.
- `POST /runs/:id/claim {claimId}` (device) -> `{run,course,envelope,materials,leaseToken,leaseExpiresAt}`; idempotent claim, single live lease per run. A renewed same-device claim may resume original mapping.
- `POST /runs/:id/heartbeat {leaseToken}` (device) -> lease status, cancellation flag, authorization change.
- `POST /runs/:id/progress {leaseToken,eventId,status,workspaceRef?,sessionId?,message?}` (device) -> `{run}`. Status is one of preparing/running/needs_input/blocked/failed/cancelled. Only real startup acknowledgment gives running. idle/turn-ended never means delivery passed.
- `POST /runs/:id/submissions {leaseToken,submissionId,sessionId,courseVersion,status:'awaiting_review',summary,checks:[{id,status:'passed'|'failed'|'not_run',source:'tool'|'learner'|'source',detail}],artifacts:[{path,mime,sha256,base64}]}` (device) -> `{run,result}`. Actual bytes/hashes/path limits validated; atomic result revision, no partial success. Do not accept completion/mastery/delivery-confirmed fields from model. User's actual acceptance is separate.
- `GET /runs/:id/artifacts/:artifactId` browser-authenticated raw bytes with attachment disposition and nosniff; HTML never served executable at coordinator origin.

Submission is a snapshot, not the end of the actor's lease. The same unexpired grant, lease and original session may continue teaching and submit later result revisions without returning to the Web on every turn. Unclaimed task polling excludes `awaiting_review` to avoid automatic restarts. A fresh Web authorization queues that same run again and keeps any live lease; only its existing `claimId` may refresh the live lease, while a different claim receives a conflict. Cancellation still requests a real stop and does not assert external rollback.

Envelope is `{algorithm:'RSA-OAEP-256+A256GCM',metadata,iv,wrappedKey,ciphertext}` base64url fields. AAD is canonical JSON with alphabetically sorted metadata keys. Device uses RSA3072 OAEP SHA256. Browser generates AES256 GCM key, encrypts normalized `{baseUrl,model,key,protocol:'openai-completions'}`, wraps raw AES key with device RSA key. `fingerprint` is lowercase SHA256 hex of exported public SPKI DER. Server validates public keys/fingerprint/metadata but never decrypts. Model credentials are private per-run Host memory, never ordinary global Models/Credentials, prompts, files, logs or uploads. Effective sessionId and allowed purpose (conversation/compaction) checked on each adapter request; other sessions fail. Persist device identity/credential and run/session map, not decrypted model settings.

Task public projection does not include envelope or device token. Course canonical instruction hash/version comes from `harness-course.js`, not learner-supplied rules. Material paths are safe relative paths, text only for initial pilot. Result artifact total <=24MiB, <=32 files, max8MiB/file, no `.env`, `.git`, node_modules, credential/session-state paths. Errors are bounded human-readable summaries without request bodies or credentials.

For a reproducible local pilot, server can serve repository static assets on the same origin and keep state in a task-specific directory outside the repository. It must not expose that data directory or keys through static file service. Online course start is disabled when no coordinator is configured; it must never display successful connection just because dsh://open was invoked.
