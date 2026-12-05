/* Applies one version- and source-bound upstream startup adaptation. Does not
 * patch installed applications, disable code signing, or write a global key. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const checkout=process.argv[2];if(!checkout)throw Error('Usage: node apply-welcome-patch.mjs /absolute/path/to/official-harness-checkout');
const root=path.resolve(checkout),manifest=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
if(manifest.version!=='0.2.3-alpha.3')throw Error('Welcome patch only supports official 0.2.3-alpha.3 / commit 841f76d.');
const target=path.join(root,'apps/desktop/src/welcome-backend.ts'),source=await fs.readFile(target,'utf8'),expected='1c8fd919d05f5372e0b4f8089a81024dfdbd54cf';
const blob=createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
if(blob!==expected)throw Error('Official welcome-backend source differs; refusing to patch. Review the new version first.');
const anchor='    return {\n      loggedIn: (await account.state()).status === \'credential-stored\',';
if(!source.includes(anchor))throw Error('Expected official welcome read() boundary not found.');
const addition=`    // Academy readiness grants only entry to the workspace, never a global
    // credential. The owned Host verifies the exact live run/session grant.
    let academyReady = false
    if (!Object.values(states).some(value => record(value) && value.configured === true)) {
      const deadline = Date.now() + 5000
      do {
        try {
          const response = await send(new URL('/api/qicheng-academy?ready=1', origin).href, {
            headers: { Cookie: cookie }, redirect: 'error', signal: AbortSignal.timeout(1500),
          })
          if (!response.ok) break
          const value: unknown = await response.json()
          academyReady = record(value) && value.ready === true && value.runtime === '0.2.3-alpha.3'
          if (academyReady) break
        } catch { break }
        await new Promise(resolve => setTimeout(resolve, 150))
      } while (Date.now() < deadline)
    }
`;
let patched=source.replace(anchor,addition+anchor).replace('hasApiKey: Object.values(states).some(value => record(value) && value.configured === true),','hasApiKey: academyReady || Object.values(states).some(value => record(value) && value.configured === true),');
if(patched===source||!patched.includes('hasApiKey: academyReady ||'))throw Error('Welcome patch was not fully applied.');
await fs.writeFile(target,patched);console.log('Patched official 0.2.3-alpha.3 source. Rebuild/sign Desktop normally; no installed binary or global credential was changed.');
