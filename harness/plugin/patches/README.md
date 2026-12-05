# Optional Desktop startup adaptation

The bundle runs on the official DSH `0.2.3-alpha.3` API. Stock Desktop checks
ordinary configured credential references before displaying its workspace.
An Academy in-memory grant deliberately creates no such reference. Stock
Desktop therefore still needs **Set up later** on a cold launch with no other
key, even though the Academy Host plugin can already receive its task.

`../scripts/apply-welcome-patch.mjs` adds one authenticated readiness read to the
official Desktop welcome backend. It accepts only version `0.2.3-alpha.3` and
the exact Git blob `1c8fd919d05f5372e0b4f8089a81024dfdbd54cf` from official commit
`841f76d3c51966375ebed9b25512ebce4ac02079`. It refuses changed sources. It does
not edit a compiled app, remove signatures, create a fake API key or bypass
the Academy run/session request guard.

Apply it to an isolated official source checkout and use the normal official
Desktop build, signing and notarization process. No Desktop binary is bundled
or published by this repository. Until that build is independently verified,
the cold-launch one-click experience must be described as pending; a working
CLI/Web runtime is not proof of the Desktop startup experience.

The signed public macOS ARM installer tested on 2026-12-05 is `0.2.2-rc.5`.
Its warm-running plugin compatibility is tested separately. The source patch
above is **not** a signed cold-start fix for that installer; it rejects rc.5
sources and no modified signed rc.5 application is delivered here.
