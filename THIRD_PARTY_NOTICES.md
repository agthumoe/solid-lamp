# Third-party notices

Only the project skill reference files are vendored. Application reference projects are linked, not copied. Each vendored file is pinned and hashed in `docs/development/skills-lock.json`.

## Vercel agent skills

Source: https://github.com/vercel-labs/agent-skills at `063bee94c3f4df8453406c830b0a7df0f2860278`.

Bundled paths: `skills/react-best-practices` and `skills/composition-patterns`. Upstream SKILL.md files declare MIT and identify Vercel as author. The selected upstream snapshot does not ship a separate LICENSE/copyright file; declarations, author metadata, README and rule attribution are preserved without inventing a copyright year.

## Supabase agent skills

Source: https://github.com/supabase/agent-skills at `c9be0e931b7930f7d02126d04774d904c381e7d7`.

Bundled path: `skills/supabase-postgres-best-practices`; upstream root MIT LICENSE is preserved alongside it. Refer to that file for the exact copyright notice.

## pstack

Source: https://github.com/cursor/plugins at `3f7f415a493a0d5d42c8a178469f0146e8e7f6a1`, path `pstack/`.

Copyright (c) 2026 Lauren Tan. MIT. Bundled skills: `tdd`, `why` and six `principle-*` skills. The upstream LICENSE is preserved in each directory.

## MIT permission text

The following permission text accompanies the above MIT declarations. Upstream author/copyright notices remain in the vendored files and the Supabase LICENSE.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
