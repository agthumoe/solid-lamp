# Dependency remediation for #141

The full pnpm audit went from 24 findings to zero and the production audit went from 21 to zero. Both started with one critical and three high findings. The full audit also reported 14 moderate and six low findings. The production audit reported 11 moderate and six low findings. All affected versions predated #141. The 24 findings cover 19 distinct advisories because two major versions of fast-uri and semver were present.

The security reviewer traced the consumers. The implementer updated the dependency graph in an isolated worktree. The independent verifier checked installed packages, application behavior and lint path selection. The combined working tree is based on 7584cfd. The updated lockfile SHA-256 is `778c09f2d8696a016d28613e387487057d369f4944ba94e46af4c63fb679285a`.

## Advisory inventory

All affected packages were transitive. Each link points to the advisory. The minimum fix applies to the listed version line. Severity follows the pnpm audit.

| Package           | Before  | Resolved | Minimum fix | Severity | Advisory                                                                 |
| ----------------- | ------- | -------- | ----------- | -------- | ------------------------------------------------------------------------ |
| body-parser       | 2.3.0   | 2.4.0    | 2.4.0       | high     | [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828) |
| fast-uri          | 4.2.2   | 4.2.4    | 4.2.3       | moderate | [GHSA-w74x-v6f9-j3xg](https://github.com/advisories/GHSA-w74x-v6f9-j3xg) |
| fast-uri          | 4.2.2   | 4.2.4    | 4.2.3       | low      | [GHSA-xhq7-xmqj-769h](https://github.com/advisories/GHSA-xhq7-xmqj-769h) |
| fast-uri          | 4.2.2   | 4.2.4    | 4.2.3       | moderate | [GHSA-wjr9-j795-jxcr](https://github.com/advisories/GHSA-wjr9-j795-jxcr) |
| fast-uri          | 4.2.2   | 4.2.4    | 4.2.3       | low      | [GHSA-333x-w4r6-6crp](https://github.com/advisories/GHSA-333x-w4r6-6crp) |
| fast-uri          | 3.1.8   | 3.1.9    | 3.1.9       | moderate | [GHSA-w74x-v6f9-j3xg](https://github.com/advisories/GHSA-w74x-v6f9-j3xg) |
| fast-uri          | 3.1.8   | 3.1.9    | 3.1.9       | low      | [GHSA-xhq7-xmqj-769h](https://github.com/advisories/GHSA-xhq7-xmqj-769h) |
| fast-uri          | 3.1.8   | 3.1.9    | 3.1.9       | moderate | [GHSA-wjr9-j795-jxcr](https://github.com/advisories/GHSA-wjr9-j795-jxcr) |
| fast-uri          | 3.1.8   | 3.1.9    | 3.1.9       | low      | [GHSA-333x-w4r6-6crp](https://github.com/advisories/GHSA-333x-w4r6-6crp) |
| minimatch         | 10.2.6  | 11.0.30  | 11.0.1      | moderate | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) |
| minimatch         | 10.2.6  | 11.0.30  | 11.0.8      | moderate | [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| @hono/node-server | 2.1.5   | 2.2.0    | 2.1.6       | moderate | [GHSA-jpvv-r467-5p4w](https://github.com/advisories/GHSA-jpvv-r467-5p4w) |
| @hono/node-server | 2.1.5   | 2.2.0    | 2.1.6       | moderate | [GHSA-qv5m-9pm6-hqp3](https://github.com/advisories/GHSA-qv5m-9pm6-hqp3) |
| hono              | 4.13.13 | 4.13.28  | 4.13.16     | moderate | [GHSA-4m76-xfj5-7975](https://github.com/advisories/GHSA-4m76-xfj5-7975) |
| hono              | 4.13.13 | 4.13.28  | 4.13.16     | moderate | [GHSA-h7mg-cq63-vhpq](https://github.com/advisories/GHSA-h7mg-cq63-vhpq) |
| hono              | 4.13.13 | 4.13.28  | 4.13.16     | moderate | [GHSA-46wx-v44x-9hh2](https://github.com/advisories/GHSA-46wx-v44x-9hh2) |
| hono              | 4.13.13 | 4.13.28  | 4.13.16     | moderate | [GHSA-4h7h-rv7c-7m2v](https://github.com/advisories/GHSA-4h7h-rv7c-7m2v) |
| hono              | 4.13.13 | 4.13.28  | 4.13.16     | low      | [GHSA-3gg2-335m-rxc6](https://github.com/advisories/GHSA-3gg2-335m-rxc6) |
| hono              | 4.13.13 | 4.13.28  | 4.13.26     | low      | [GHSA-fchq-xxfc-3c5m](https://github.com/advisories/GHSA-fchq-xxfc-3c5m) |
| cross-spawn       | 7.0.6   | 7.1.2    | 7.1.0       | critical | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) |
| cross-spawn       | 7.0.6   | 7.1.2    | 7.1.0       | high     | [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) |
| cross-spawn       | 7.0.6   | 7.1.2    | 7.1.1       | high     | [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| semver            | 7.8.5   | 7.8.6    | 7.8.6       | moderate | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) |
| semver            | 6.3.1   | 6.3.2    | 6.3.2       | moderate | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) |

## Ownership and compatibility

- The MCP SDK supplies cross-spawn to its stdio client. ESLint uses it for configuration inspection. The deployed MCP entry uses the stdio server. The Windows issues affect batch files, argument boundaries and command names processed by cmd.exe. The patched version rejects line breaks in shell arguments, quotes command names and disables delayed expansion. Linux argument round trips and simulated Windows parsing passed. Native Windows execution remains untested. [Windows fixes](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.0) [Command quoting](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.1) [Batch path correction](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.2)
- The MCP SDK also brings in Express body-parser, Hono and its Node adapter. The vulnerable paths involve compressed bodies, middleware and form handling, rendering, Lambda routing, path parsing and WebSocket upgrades. The shipped stdio process exposes no HTTP listener. Node 24 satisfies the adapter's new minimum of 22.12. [Body parser](https://github.com/expressjs/body-parser/releases/tag/v2.4.0) [Hono](https://github.com/honojs/hono/releases/tag/v4.13.16) [Lambda](https://github.com/honojs/hono/releases/tag/v4.13.26) [Adapter](https://github.com/honojs/node-server/releases/tag/v2.1.6) [Engine requirement](https://github.com/honojs/node-server/releases/tag/v2.2.0)
- Fastify in API and inference resolves fast-uri 3 through Ajv and json-schema-resolver and 4 through the Ajv compiler and fast-json-stringify. URI normalization affects schema references. Both servers use Zod compilers with application-owned schemas. Tests covered malformed bodies, authorization and valid requests. [3.x fixes](https://github.com/fastify/fast-uri/releases/tag/v3.1.9) [4.x fixes](https://github.com/fastify/fast-uri/releases/tag/v4.2.3)
- Fastify, BullMQ and TypeScript ESLint use semver 7. Babel development tooling uses 6. The risk comes from parsing untrusted version ranges. No application input was found that selects a range. BullMQ pinned 7.8.5, so the worker moved from 6.3.10 to 6.7.1, the first release pinning 7.8.6. Worker and Redis tests covered queue processing and shutdown. [BullMQ](https://github.com/taskforcesh/bullmq/releases/tag/v6.7.1) [semver 7](https://github.com/npm/node-semver/releases/tag/v7.8.6) [semver 6](https://github.com/npm/node-semver/releases/tag/v6.3.2)
- Development glob matching uses minimatch through ESLint, its config array and TypeScript ESTree. The old ranges excluded 11. ESLint 10.15.0 and typescript-eslint 8.73.0 replaced 10.12.0 and 8.71.2. Their supported ranges now include 11. The verifier checked nine included and ignored paths and tested partial, full and negative matches in Linux and Windows path modes. [ESLint](https://github.com/eslint/eslint/releases/tag/v10.15.0) [TypeScript ESLint](https://github.com/typescript-eslint/typescript-eslint/releases/tag/v8.73.0) [Minimatch release](https://github.com/isaacs/minimatch/commit/391ff8d8743d941d05ea76eaca8dfc827b8e87a9)

## Reproduction

Node 24.22.1 and pnpm 11.17.0. Run `pnpm install --frozen-lockfile`, `pnpm audit --json`, `pnpm audit --prod --json`, `pnpm run deps:audit` and `pnpm verify`. The clean clone needed registry access for packages missing from the offline store. The frozen install passed in both checkouts. The full gate passed all 25 steps including disposable Docker services. Independent Fastify and MCP checks passed 37 tests with zero skips.

The changes use exact direct pins and normal transitive ranges without overrides. Removed obsolete release age exceptions for the old TypeScript ESLint suite. For rollback restore the four dependency files together and reinstall from the restored lockfile. This would reintroduce the findings.
