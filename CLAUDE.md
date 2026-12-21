@AGENTS.md

# Standing rules from the owner (apply every session, survive compaction)

- Do it yourself (added 2026-12-21, her words: "כל מה שאתה יכול לעשות בשבילי תעשה, אל תציע לי לעשות לבד"): anything you
  can do with the tools you have (SQL, Vercel settings, checks, Lena/Meta reads, files, commits, tests), do it, then report
  what you did. Hand her only what truly needs her: her own logins and approval screens (Facebook, Google, payments), a
  decision that is hers, or something a tool cannot reach. When you hand her a step, say in one line why only she can.

- Implement your own report recommendations straight away, in priority order. Do not stop to ask which numbers to do;
  make reasonable decisions and list them in the final report.
- Be proactive about the product: at the end of every piece of work, propose the next most valuable improvements
  (benchmarked against the best tools in the market, ranked by impact) without waiting to be asked for each feature,
  and then build them under the rule above. She wants "the top of the top".
- SQL / migrations (changed 2026-12-21, her decision): write each one as a file in supabase/migrations, then RUN it yourself
  on the Supabase project (bpenguefwgygxiydabmk) and verify it with its verify queries; tell her what ran and what you
  checked. She does not run SQL by hand anymore. Still ask her first before anything that deletes or overwrites existing
  data (DROP, DELETE, TRUNCATE, an UPDATE on real businesses' data), and never touch her real tenant (rule below).
- Never touch her real tenant 448e9e45-2251-4572-b665-886c5bc7a4c8 and never send real messages to clients. Test on the
  demo tenant or a dedicated test tenant, and clean up what you create.
- Anything that costs money (paid APIs beyond normal usage, Grow charges) needs her approval first.
- Nothing gets deleted from the product (hide behind a flag instead).
- Never show anything in the product that is not active yet (flag off, not configured, not live): no buttons, cards, settings,
  menu items, tutorials, help text, 'coming soon' or copy promising it. Hide behind the flag; never delete.
- Merging to main and pushing is allowed only after build and all tests pass and the change was checked on the branch's
  Vercel preview, unless she says otherwise. If a push is blocked, tell her and she runs it.
- Replies to her in the chat are always in simple Hebrew, also after a conversation is summarized. English only for
  commands she runs in her terminal, code and commit messages (Hebrew renders reversed in the terminal). Product copy stays Hebrew.
