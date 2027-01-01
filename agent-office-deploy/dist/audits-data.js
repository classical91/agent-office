/* Structured audit history. Append new weekly records; preserve older entries. */
window.AUDITS = [
  {
    "id": "weekly-2026-11-22-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit",
    "auditedAt": "2026-11-22",
    "note": "At risk: non-durable fallback and keyless queue ID overwrite remain verified; CI passed Nov 21; new screenshot summary route requires integration verification.",
    "overallStatus": "At risk — production unverified",
    "repository": "classical91/farm-bot",
    "defaultBranch": "main",
    "commit": "48bb63d6ac8050bd1805d7423390b767e5836495",
    "scope": "Inventoried 25 accessible repositories; compared six priority repositories' recent commits. Reviewed FarmBot default branch app, Prisma init, health/readiness, Railway config, queue insertion, package scripts, recent screenshot-summary commit and recent GitHub Actions CI. Production DB, credentials, delivery receipts and live Railway deployment not independently checked.",
    "priorityRanking": [
      {
        "repository": "classical91/farm-bot",
        "priority": "P1",
        "reason": "Production publishing; verified queue durability and overwrite risks; active integration changes"
      },
      {
        "repository": "classical91/agent-office",
        "priority": "P1",
        "reason": "Owns audit data and operational dashboard; recent changes"
      },
      {
        "repository": "classical91/market-dashboard",
        "priority": "P1",
        "reason": "Rapid development and publishing integration dependency"
      },
      {
        "repository": "classical91/main-hub",
        "priority": "P1",
        "reason": "Production entry point and system logs; active changes"
      },
      {
        "repository": "classical91/mission-control",
        "priority": "P2",
        "reason": "Automation command deck; older default-branch activity"
      },
      {
        "repository": "classical91/traderclaw",
        "priority": "P2",
        "reason": "Trading signal integrity; less recent default-branch activity"
      },
      {
        "repository": "classical91/webclaw-service-hub",
        "priority": "P2",
        "reason": "Integration service; not deeply reviewed"
      },
      {
        "repository": "classical91/spirituality",
        "priority": "P2",
        "reason": "User-facing application; lower publishing impact"
      }
    ],
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FB-22-H1",
          "classification": "Verified code finding; production impact unverified",
          "summary": "buildApp chooses MemoryFarmbotRepository when getPrismaClient returns null for absent DATABASE_URL or constructor failure. /health always returns ok, /ready always reports memory, and Railway checks /health.",
          "impact": "Non-durable queue writes can be accepted without a failing health probe.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts"
        },
        {
          "id": "FB-22-H2",
          "classification": "Verified code finding; production collision not observed",
          "summary": "Keyless createUiQueueItem uses insertUiQueueItem, whose upsert updates existing non-screenshot records on numeric ID collision.",
          "impact": "One queued post may overwrite another and reset delivery state.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
        }
      ],
      "medium": [
        {
          "id": "FB-22-M1",
          "classification": "Likely issue",
          "summary": "Queue slot selection reads latest scheduled item inside a transaction without an obvious shared lane-level lock for generic inserts; concurrency test required.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
        },
        {
          "id": "FB-22-M2",
          "classification": "Assumption requiring verification",
          "summary": "Nov 21 Screenshot Inbox read-only summary route for Main Hub System Logs requires end-to-end authorization and dashboard validation.",
          "evidence": "https://github.com/classical91/farm-bot/commit/48bb63d6ac8050bd1805d7423390b767e5836495"
        }
      ],
      "low": [
        {
          "id": "FB-22-L1",
          "classification": "Recommendation",
          "summary": "Measure history query latency before optimizing; no regression established."
        }
      ]
    },
    "brokenOrIncomplete": [
      "Fail-closed production persistence and truthful readiness remain incomplete.",
      "Keyless queue ID collision safety remains incomplete.",
      "Screenshot summary route to Main Hub needs live integration validation."
    ],
    "previousFindings": [
      {
        "finding": "Memory fallback and misleading readiness",
        "status": "Still open",
        "detail": "Reconfirmed in app.ts, prisma.ts, health.routes.ts and railway.json."
      },
      {
        "finding": "Keyless queue ID overwrite",
        "status": "Still open",
        "detail": "Reconfirmed in createUiQueueItem and upsert update path."
      },
      {
        "finding": "Shared scheduling concurrency",
        "status": "Still open (likely)",
        "detail": "Generic slot selection lacks demonstrated lane-wide lock; no race reproduced."
      },
      {
        "finding": "TradingView and Top 10 integration",
        "status": "Requires verification",
        "detail": "Not independently smoke-tested; no new fix claimed."
      },
      {
        "finding": "Retired direct queue helper",
        "status": "No longer relevant",
        "detail": "Not counted as active."
      }
    ],
    "fixedIssues": [],
    "outstandingIssues": [
      "Non-durable memory fallback and inaccurate readiness",
      "Keyless queue ID overwrite",
      "Potential scheduling race",
      "New screenshot summary integration not verified"
    ],
    "recommendedFixes": [
      "1. Require PostgreSQL for production startup; make /ready verify database and configure Railway to probe /ready.",
      "2. Make keyless queue insertion collision-safe, never overwrite a distinct row, and add regression tests.",
      "3. Serialize lane slot allocation with a shared transactional lock and test concurrent intake.",
      "4. Verify Screenshot Inbox summary authorization and Main Hub rendering; run publishing delivery smoke tests."
    ],
    "quickWins": [
      "Add production missing-DATABASE_URL readiness test.",
      "Add keyless same-ID overwrite regression test.",
      "Check screenshot-summary API response authorization in staging."
    ],
    "thisWeeksFocus": [
      "Fail closed on missing/unavailable persistent storage.",
      "Prevent keyless queue overwrites.",
      "Verify screenshot-summary and queue integration."
    ],
    "safeToDefer": [
      "Cosmetic refactoring",
      "History query optimization without measured latency"
    ],
    "checks": {
      "sourceInspection": "Completed from GitHub default branch",
      "localTests": "Not executed; connector does not run code",
      "ci": "FarmBot CI successful 2026-11-21, https://github.com/classical91/farm-bot/actions/runs/44934103420",
      "production": "Not verified",
      "dashboardData": "JSON parsed and historical count preserved before write"
    },
    "references": [
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/lib/prisma.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/routes/health.routes.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
    ]
  },
  {
    "id": "weekly-2026-11-15-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit",
    "auditedAt": "2026-11-15",
    "note": "At risk: verified non-durable fallback and keyless queue upsert overwrite; recent TradingView and Market Dashboard intake changes increase integration test priority.",
    "overallStatus": "At risk — production not verified",
    "repository": "classical91/farm-bot",
    "defaultBranch": "main",
    "commit": "005b2a0d6dedcf7c39835ce5ffaffb163fe1fff4",
    "scope": "Inventoried 25 accessible repositories. Reviewed FarmBot current default branch, Nov 9–14 commits, app/auth/CORS, Prisma initialization, health routes, queue insertion, API scripts, Railway configuration, and prior Nov 8 audit. Production environment, CI execution, deployment and end-to-end delivery not independently verified.",
    "priorityRanking": [
      {
        "repository": "classical91/farm-bot",
        "priority": "P1",
        "reason": "Automated publishing and queue durability; recent TradingView converter and Market Dashboard Top 10 integration; verified storage and ID safety gaps."
      },
      {
        "repository": "classical91/agent-office",
        "priority": "P1",
        "reason": "Operational dashboard and audit history; active changes."
      },
      {
        "repository": "classical91/market-dashboard",
        "priority": "P1",
        "reason": "News feed provider for newly added FarmBot Top 10 intake; active changes."
      },
      {
        "repository": "classical91/main-hub",
        "priority": "P1",
        "reason": "Production dashboard entry point and routing."
      },
      {
        "repository": "classical91/mission-control",
        "priority": "P2",
        "reason": "Automation command deck; narrower evidence this run."
      },
      {
        "repository": "classical91/traderclaw",
        "priority": "P2",
        "reason": "Trading integrations and data integrity."
      },
      {
        "repository": "classical91/webclaw-service-hub",
        "priority": "P2",
        "reason": "Integration surface."
      },
      {
        "repository": "classical91/spirituality",
        "priority": "P2",
        "reason": "User-facing application, lower publishing blast radius."
      }
    ],
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FB-15-H1",
          "classification": "Verified finding (code); production state unverified",
          "summary": "buildApp selects MemoryFarmbotRepository when getPrismaClient returns null for missing DATABASE_URL or constructor failure. /health always returns ok and /ready always returns ready with adapter memory, independent of database state.",
          "impact": "API may acknowledge non-durable queue writes and appear healthy while storage is unavailable.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts"
        },
        {
          "id": "FB-15-H2",
          "classification": "Verified finding (code); triggering collision not observed in production",
          "summary": "createUiQueueItem without idempotencyKey calls insertUiQueueItem directly; that method uses upsert by numeric ID and updates an existing non-screenshot row, potentially overwriting a different post on ID collision.",
          "impact": "Distinct keyless submissions sharing an ID can replace queued content or reset delivery state.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
        }
      ],
      "medium": [
        {
          "id": "FB-15-M1",
          "classification": "Likely issue; concurrency reproduction needed",
          "summary": "Queue scheduling reads latest slot and writes a new item within a transaction without an obvious shared lane-level lock; concurrent independent intake paths may select overlapping slots.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
        },
        {
          "id": "FB-15-M2",
          "classification": "Assumption requiring verification",
          "summary": "New TradingView article-to-X converter and Market Dashboard Top 10 news-batch ingestion landed Nov 14; full authentication, deduplication, parsing and publish receipts not smoke-tested.",
          "evidence": "https://github.com/classical91/farm-bot/commit/3725f189a3af3651a136bc262f8b86b6b2524d15"
        }
      ],
      "low": [
        {
          "id": "FB-15-L1",
          "classification": "Recommendation",
          "summary": "Measure audit/history and batch-read latency before query optimization; no performance regression verified."
        }
      ]
    },
    "brokenOrIncomplete": [
      "Production durability guarantee and truthful readiness are incomplete in source.",
      "Keyless ID collision safety incomplete in Prisma queue insertion.",
      "New TradingView/Top 10 integrations require end-to-end verification; no outage confirmed."
    ],
    "previousFindings": [
      {
        "finding": "Memory fallback and misleading readiness",
        "status": "Still open",
        "detail": "Reconfirmed in app.ts, prisma.ts and health.routes.ts."
      },
      {
        "finding": "Keyless queue ID collision",
        "status": "Still open",
        "detail": "Reconfirmed in createUiQueueItem and upsert update path."
      },
      {
        "finding": "Shared scheduling concurrency",
        "status": "Still open (likely issue)",
        "detail": "No shared lock visible in queue insertion; race test needed."
      },
      {
        "finding": "Screenshot Inbox validation",
        "status": "Requires verification",
        "detail": "No end-to-end test executed; new converter integrations now take precedence."
      },
      {
        "finding": "Retired direct queue helper",
        "status": "No longer relevant",
        "detail": "Not included as active finding."
      }
    ],
    "fixedIssues": [],
    "outstandingIssues": [
      "Persistent queue fallback and false readiness",
      "Keyless queue ID overwrite",
      "Scheduling concurrency risk",
      "New integrations lack independently verified delivery test"
    ],
    "recommendedFixes": [
      "1. Require Postgres in production; fail startup/readiness when unavailable, use DB-backed /ready for deployment health checks.",
      "2. Replace keyless queue upsert overwrite with insert-only collision-safe ID allocation and regression tests.",
      "3. Serialize shared dispatch-lane slot selection transactionally and test concurrent intakes.",
      "4. Run TradingView and Market Dashboard Top 10 intake through authorization, deduplication, queue and delivery receipt smoke tests.",
      "5. Review deployment environment, migrations and credential separation without exposing secrets."
    ],
    "quickWins": [
      "Add production missing-DATABASE_URL readiness regression test.",
      "Add two keyless posts with same ID test ensuring neither is overwritten.",
      "Check the latest CI and smoke-test new news intake."
    ],
    "thisWeeksFocus": [
      "Fail closed on unavailable persistent storage.",
      "Eliminate keyless queue overwrites.",
      "Test newly added TradingView and Top 10 intake end-to-end."
    ],
    "safeToDefer": [
      "Cosmetic UI refactors",
      "Unmeasured historical query optimization"
    ],
    "checks": {
      "sourceInspection": "Completed",
      "localTests": "Not executed",
      "ci": "Not independently verified",
      "production": "Not verified",
      "dashboardData": "JSON parse and history count verified before write"
    },
    "references": [
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/routes/health.routes.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
    ]
  },
  {
    "id": "weekly-2026-11-08-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit",
    "auditedAt": "2026-11-08",
    "note": "At risk · screenshot inbox and X rewrite paths changed Nov 7; persistent queue fallback and false readiness remain verified in source.",
    "overallStatus": "At risk — production not verified",
    "repository": "classical91/farm-bot",
    "defaultBranch": "main",
    "commit": "845d5ca27de6ef659797557a068e753330280272",
    "scope": "25 accessible repositories inventoried; focused review of current FarmBot app.ts, Prisma initialization, health routes, Railway healthcheck, queue repository and X-link scheduling. Recent Nov 6–7 commit subjects inspected. Live production state and end-to-end tests not verified.",
    "priorityRanking": [
      {
        "repository": "classical91/farm-bot",
        "priority": "P1",
        "reason": "Production X/Telegram publishing; active Nov 7 screenshot intake and queue changes; persistent-storage risk confirmed."
      },
      {
        "repository": "classical91/agent-office",
        "priority": "P1",
        "reason": "Central audit history and operational dashboard; active changes."
      },
      {
        "repository": "classical91/market-dashboard",
        "priority": "P1",
        "reason": "Market data and X/YouTube integrations; recent commits."
      },
      {
        "repository": "classical91/main-hub",
        "priority": "P1",
        "reason": "Production entry point and dashboard routing; recent commits."
      },
      {
        "repository": "classical91/mission-control",
        "priority": "P2",
        "reason": "Command deck orchestration surface; requires deeper review."
      },
      {
        "repository": "classical91/traderclaw",
        "priority": "P2",
        "reason": "Trading signal integrity; important but less recent evidence."
      },
      {
        "repository": "classical91/webclaw-service-hub",
        "priority": "P2",
        "reason": "Automation integration surface."
      },
      {
        "repository": "classical91/flashcards",
        "priority": "P2",
        "reason": "Active user-facing project; lower operational impact."
      },
      {
        "repository": "classical91/spirituality",
        "priority": "P2",
        "reason": "User-facing content; lower security impact."
      },
      {
        "repository": "classical91/diet-plan",
        "priority": "P3",
        "reason": "Lower publishing blast radius."
      }
    ],
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FB-08-H1",
          "classification": "Verified finding (code); production impact unverified",
          "summary": "Missing DATABASE_URL or Prisma constructor failure selects MemoryFarmbotRepository; /health returns ok and /ready returns ready with adapter memory. Railway probes /health.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
          "impact": "Queue writes can be acknowledged without durable persistence if production database configuration fails."
        }
      ],
      "medium": [
        {
          "id": "FB-08-M1",
          "classification": "Verified code gap; concurrency consequence likely",
          "summary": "X-link timed intake uses advisory lock news-create-stories; prior approved news scheduling uses a different lock. Shared manual-lane serialization remains unproven.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/farmclaw-x-links.ts"
        },
        {
          "id": "FB-08-M2",
          "classification": "Assumption requiring verification",
          "summary": "New Screenshot Inbox and X rewrite/crop flows landed Nov 7; end-to-end upload, queue, and publish regression checks not executed in this audit.",
          "evidence": "https://github.com/classical91/farm-bot/commit/845d5ca27de6ef659797557a068e753330280272"
        },
        {
          "id": "FB-08-M3",
          "classification": "Likely issue; not reconfirmed against full queue method",
          "summary": "Previous audit flagged keyless queue ID collisions; queue repository includes keyed allocation but keyless behavior requires targeted regression verification.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts"
        }
      ],
      "low": [
        {
          "id": "FB-08-L1",
          "classification": "Recommendation",
          "summary": "Measure news-batch history query latency before optimizing; no observed regression.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        }
      ]
    },
    "brokenOrIncomplete": [
      "Persistent storage fail-closed and truthful readiness not implemented in reviewed source.",
      "Live screenshot-to-queue and X/Telegram delivery not independently verified.",
      "Shared scheduling concurrency and keyless queue collision regression coverage not verified."
    ],
    "previousFindings": [
      {
        "finding": "Memory fallback and misleading readiness",
        "status": "Still open",
        "detail": "app.ts, health.routes.ts, prisma.ts and railway.json still demonstrate the issue."
      },
      {
        "finding": "Keyless queue ID collisions",
        "status": "Requires verification",
        "detail": "Prior finding remains a test priority; this run did not inspect complete method implementation."
      },
      {
        "finding": "Manual-lane scheduling concurrency",
        "status": "Still open",
        "detail": "X-link lock remains news-create-stories, distinct from previously audited news scheduling lock."
      },
      {
        "finding": "Cross-source URL deduplication",
        "status": "Requires verification",
        "detail": "X-link code checks queue and selected batches; complete reverse-path policy not rechecked."
      },
      {
        "finding": "Retired direct queue route",
        "status": "No longer relevant",
        "detail": "Not reinstated as active finding."
      }
    ],
    "fixedIssues": [
      "Nov 7 commit explicitly rejects non-image Screenshot Inbox uploads (code commit observed; runtime unverified).",
      "Nov 6 commit archives rejected news previews immediately (commit observed; runtime unverified)."
    ],
    "outstandingIssues": [
      "Fail-closed production persistence and real readiness probe",
      "Shared manual-lane scheduling concurrency",
      "Keyless queue collision verification",
      "Screenshot Inbox and X rewrite end-to-end regression checks",
      "Production X/Telegram receipts and Railway database configuration"
    ],
    "recommendedFixes": [
      "1. Fail closed on absent/unusable production Postgres; probe database in /ready and configure Railway to use /ready.",
      "2. Add keyless duplicate-ID and shared-lane scheduling concurrency regression tests; fix confirmed overwrite or slot races.",
      "3. Run screenshot upload → crop → queue → dispatch and X rewrite end-to-end tests with delivery receipts.",
      "4. Confirm symmetric canonical URL deduplication across intake paths.",
      "5. Check deployed database/migrations and X/Telegram credential separation."
    ],
    "quickWins": [
      "Add readiness regression test with missing DATABASE_URL in production mode.",
      "Inspect keyless createUiQueueItem and add same-ID collision test.",
      "Run non-image upload rejection test for Screenshot Inbox."
    ],
    "thisWeeksFocus": [
      "Make production storage fail closed with truthful readiness.",
      "Verify and fix queue collision/scheduling concurrency.",
      "Regression-test new Screenshot Inbox to publication flow."
    ],
    "safeToDefer": [
      "Cosmetic dashboard changes.",
      "History-query optimization without latency evidence."
    ],
    "checks": [
      "Read source from connected GitHub on 2026-11-08; no tests executed.",
      "Recent commits through Nov 7 observed; CI and Railway deployment not independently checked.",
      "Audit record validates as JSON before GitHub write."
    ],
    "references": [
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/routes/health.routes.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/railway.json",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/farmclaw-x-links.ts"
    ]
  },
  {
    "id": "weekly-2026-11-01-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit",
    "auditedAt": "2026-11-01",
    "note": "At risk · selected X-link timed publishing restored and keyed queue-ID collision protection improved; persistent-storage and cross-path scheduling safeguards remain open.",
    "overallStatus": "At risk — production not verified",
    "repository": "classical91/farm-bot",
    "defaultBranch": "main",
    "commit": "5f13c5bd95b3af69b4dde406ec82b0b981a8a9ee",
    "scope": "25 accessible repositories inventoried. Focused source review of FarmBot main, recent X-link changes, queue persistence, identity and scheduling, authentication, tests, CI, and previous audit. Agent Office now owns audit data; Main Hub redirects /audits.html there. Live Railway database, credentials and publication receipts were not accessible.",
    "priorityRanking": [
      {
        "repository": "classical91/farm-bot",
        "priority": "P1",
        "reason": "Automated X/Telegram publishing and newly restored timed X-link intake; unresolved queue durability, identity and scheduling risks; seven commits on Oct 30 since the prior audited commit."
      },
      {
        "repository": "classical91/agent-office",
        "priority": "P1",
        "reason": "Production orchestration and security surface; Audit Log moved here Oct 29 and now owns audit history; latest CI passed."
      },
      {
        "repository": "classical91/market-dashboard",
        "priority": "P1",
        "reason": "Market-data integrity and Oct 30 change coupled to FarmClaw selected X-link timers."
      },
      {
        "repository": "classical91/main-hub",
        "priority": "P1",
        "reason": "Central dashboard and redirects to the Agent Office Audit Log; rapid Oct 29–31 feature changes."
      },
      {
        "repository": "classical91/flashcards",
        "priority": "P2",
        "reason": "Active Oct 31 UX changes; lower production blast radius than publishing/agent systems."
      },
      {
        "repository": "classical91/diet-plan",
        "priority": "P2",
        "reason": "Oct 25 supplement-calendar changes; check integration and data persistence in a future pass."
      },
      {
        "repository": "classical91/spirituality",
        "priority": "P2",
        "reason": "Oct 23 site-audit changes; follow up if deployment or checks regress."
      },
      {
        "repository": "classical91/traderclaw",
        "priority": "P2",
        "reason": "Trading automation is sensitive to data integrity; no new default-branch commit since Sep 18 in checked history."
      },
      {
        "repository": "classical91/webclaw-service-hub",
        "priority": "P2",
        "reason": "Service automation; lower recent activity in checked history."
      },
      {
        "repository": "classical91/Rank-Forge",
        "priority": "P3",
        "reason": "Older and limited activity; defer absent new deployment or failures."
      }
    ],
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FB-01-H1",
          "classification": "Verified code risk; production configuration requires verification",
          "summary": "General API still selects MemoryFarmbotRepository when getPrismaClient returns null, including missing DATABASE_URL or Prisma construction failure. /health always returns ok, /ready advertises a hard-coded memory adapter, and the API Railway healthcheck targets /health.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
          "impact": "A misconfigured deployment can accept queue writes that disappear on restart without failing its configured healthcheck."
        },
        {
          "id": "FB-01-H2",
          "classification": "Verified remaining code path; production collision unconfirmed",
          "summary": "Keyed generic queue inserts now allocate a free ID and are covered by a real-Postgres collision test. However, createUiQueueItem without idempotencyKey still calls insertUiQueueItem, which uses upsert({where:{id}}) and can replace an unrelated existing row on ID reuse.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts",
          "impact": "Keyless callers with colliding IDs may overwrite a queued post or reset its dispatch state; scope depends on which active intake paths omit keys."
        }
      ],
      "medium": [
        {
          "id": "FB-01-M1",
          "classification": "Verified missing shared lock; concurrency outcome requires database test",
          "summary": "News-batch schedule holds 'news-schedule-manual'; newly restored X-link timed enqueue holds 'news-create-stories'; generic queue insertion holds neither. All book slots from the same manual lane, so simultaneous intakes can select overlapping dispatch times.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/farmclaw-x-links.ts"
        },
        {
          "id": "FB-01-M2",
          "classification": "Likely cross-source duplication gap",
          "summary": "X-link intake now checks existing generic queue URLs and selected news batches, but NewsBatches.create checks other news batches and X-link receipts, not all generic queue URLs. Cross-source duplicate policy is asymmetric.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        },
        {
          "id": "FB-01-M3",
          "classification": "Assumption requiring verification",
          "summary": "Actual Railway DATABASE_URL, applied migrations, dispatch worker ownership, X/Telegram credentials and end-to-end approval-to-delivery receipts could not be checked. A green CI run is not proof of production delivery.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/railway.json"
        }
      ],
      "low": [
        {
          "id": "FB-01-L1",
          "classification": "Recommendation; performance unmeasured",
          "summary": "News batch list history uses per-batch transactions; measure latency before optimizing. No performance regression confirmed.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        }
      ]
    },
    "brokenOrIncomplete": [
      "No live publishing outage verified. Production fail-closed storage and readiness are incomplete in source.",
      "Manual-lane slot allocation is not serialized across X-link, approved news-batch and generic queue paths.",
      "Cross-source duplicate protection and keyless queue identity handling remain incomplete."
    ],
    "previousFindings": [
      {
        "finding": "General queue memory fallback and misleading readiness",
        "status": "Still open",
        "detail": "app.ts still chooses MemoryFarmbotRepository when Prisma is unavailable; /health and /ready do not validate persistent storage."
      },
      {
        "finding": "Generic queue ID collision overwrite",
        "status": "Improved",
        "detail": "Keyed intake collision now allocates an unused ID, with a real-Postgres regression test. Keyless intake still uses upsert by caller-supplied ID."
      },
      {
        "finding": "Manual queue scheduling concurrency",
        "status": "Still open",
        "detail": "New X-link timed enqueue uses a different advisory lock from approved news-batch scheduling; generic queue insertion has neither."
      },
      {
        "finding": "Cross-batch news article duplicates",
        "status": "Improved",
        "detail": "Canonical cross-batch news check remains; X-link enqueue adds queue/receipt checks. Full cross-source symmetry is not established."
      },
      {
        "finding": "Retired FarmClaw direct queue helper",
        "status": "No longer relevant",
        "detail": "Legacy queue-x-link.mjs still rejects direct queueing; the new scoped /farmclaw/v1/x-links route is a different, reviewed timed-intake flow."
      },
      {
        "finding": "Approval receipt and queue integrity guards",
        "status": "Improved",
        "detail": "Database-backed approval checks and protected news-batch routes remain; no live Railway approval/delivery verification."
      }
    ],
    "fixedIssues": [
      "Keyed generic queue ID collision is addressed in source with free-ID allocation and a real-Postgres test (keyless case remains open).",
      "Selected FarmClaw X links again enter a timed queue through a scoped route with durable receipts; Oct 30 CI passed. Live delivery not independently verified.",
      "Audit Log ownership moved from Main Hub to Agent Office, and Main Hub now issues a redirect; all eight prior audit records remain in structured data."
    ],
    "outstandingIssues": [
      "Production API memory fallback and false-positive readiness",
      "Keyless generic queue ID collision overwrite",
      "Shared manual-lane scheduling lock across all intake paths",
      "Asymmetric cross-source URL deduplication",
      "Live Railway configuration and X/Telegram delivery smoke test"
    ],
    "recommendedFixes": [
      "1. Fail closed when production PostgreSQL is missing or unusable; implement a real /ready DB probe and point Railway healthcheck to /ready.",
      "2. Remove upsert-on-ID-collision for keyless generic queue creation; assign collision-safe server IDs or reject duplicates and test both keyed/keyless concurrent cases.",
      "3. Use one shared transaction-level manual-lane scheduling lock for generic queue, X-link timed enqueue and approved news batches; test simultaneous connections.",
      "4. Centralize canonical URL duplicate checks across news-batch, X-link and generic queue intakes with a documented retention window.",
      "5. Run a controlled production smoke test for durable queue after restart, migration status, timers, X publication and Telegram receipts."
    ],
    "quickWins": [
      "Add a test asserting /ready rejects memory mode in production.",
      "Add a keyless same-ID collision regression test before changing upsert behavior.",
      "Assert X-link and approved news-batch timers never overlap under concurrent Postgres writes."
    ],
    "thisWeeksFocus": [
      "Make production queue storage fail closed and readiness truthful.",
      "Finish keyless queue ID collision safety.",
      "Serialize all manual-lane scheduling paths and test concurrency."
    ],
    "safeToDefer": [
      "History-query optimization until measured latency justifies it.",
      "Cosmetic UI changes unrelated to queue reliability."
    ],
    "checks": [
      "FarmBot main CI succeeded on 2026-10-30 for commit 5f13c5bd (GitHub Actions run 41141939688); includes frontend and API checks with Postgres in CI.",
      "Agent Office master CI succeeded on 2026-10-29 for commit 52ff09d (GitHub Actions run 40912347985).",
      "Inspected FarmBot main and recent X-link changes; no new FarmBot tests or live Railway delivery checks were executed in this audit.",
      "Main Hub source redirects /audits.html to Agent Office; external live URL verification was unavailable."
    ],
    "references": [
      "https://github.com/classical91/farm-bot/actions/runs/41141939688",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/farmclaw-x-links.ts",
      "https://github.com/classical91/agent-office/blob/master/agent-office-deploy/dist/audits-data.js",
      "https://github.com/classical91/main-hub/blob/main/server.js"
    ]
  },
  {
    "id": "weekly-2026-10-25-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit",
    "auditedAt": "2026-10-25",
    "note": "At risk · cross-batch duplicate guard improved; production persistence and queue scheduling still need attention.",
    "overallStatus": "At risk — production not verified",
    "repository": "classical91/farm-bot",
    "defaultBranch": "main",
    "commit": "a22e7e6df4c9ff7b339a0755ec96b62cda397a78",
    "scope": "25 accessible repositories inventoried; focused source review of FarmBot, its recent changes, CI and previous findings. No live Railway credentials or production database access.",
    "priorityRanking": [
      {
        "repository": "classical91/farm-bot",
        "priority": "P1",
        "reason": "X/Telegram publishing, approval and queue durability; unresolved production-impact risks; 8 commits since Oct 18."
      },
      {
        "repository": "classical91/main-hub",
        "priority": "P1",
        "reason": "Central production dashboard, recent rapid changes and audit-history ownership."
      },
      {
        "repository": "classical91/agent-office",
        "priority": "P1",
        "reason": "Active scheduling/integration work and earlier security audit requiring follow-up."
      },
      {
        "repository": "classical91/market-dashboard",
        "priority": "P1",
        "reason": "Production market-data integrity and new Telegram routing changes."
      },
      {
        "repository": "classical91/spirituality",
        "priority": "P2",
        "reason": "Recent site audit and active feature development."
      },
      {
        "repository": "classical91/traderclaw",
        "priority": "P2",
        "reason": "Trading-related automation; no newer commit than Sep 18 in checked history."
      },
      {
        "repository": "classical91/webclaw-service-hub",
        "priority": "P2",
        "reason": "Service automation and agent guidance; last checked change Sep 18."
      },
      {
        "repository": "classical91/Rank-Forge",
        "priority": "P3",
        "reason": "Older activity; reassess when deployment or development resumes."
      }
    ],
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FB-25-H1",
          "classification": "Verified code risk; production configuration unverified",
          "summary": "General API silently falls back to nonpersistent memory when DATABASE_URL is missing or Prisma client initialization fails. /health still reports ok and /ready reports a hard-coded memory adapter, while Railway checks /health.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
          "impact": "Queue data can disappear after restart if production is misconfigured; the healthcheck would not detect it."
        },
        {
          "id": "FB-25-H2",
          "classification": "Verified code risk; collision impact conditional",
          "summary": "Generic queue inserts without idempotency keys use an upsert keyed by a caller-supplied numeric ID. If two unrelated saves reuse an ID, the existing queue item can be overwritten rather than rejected.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts",
          "impact": "Possible lost or unexpectedly changed queued content; no production collision confirmed."
        }
      ],
      "medium": [
        {
          "id": "FB-25-M1",
          "classification": "Verified missing shared lock; runtime race likely",
          "summary": "News-batch scheduling takes an advisory lock, but generic manual queue insertion reads the same lane's latest slot and books a new one without that lock. Concurrent writes can reserve overlapping slots.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        },
        {
          "id": "FB-25-M2",
          "classification": "Likely issue requiring integration test",
          "summary": "News-batch cross-batch URL checks query NewsBatch revisions, not independently created generic queue items; idempotency keys only protect retries of the same intake. Duplicate stories across intake paths remain possible.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        },
        {
          "id": "FB-25-M3",
          "classification": "Assumption requiring verification",
          "summary": "Actual Railway DATABASE_URL, migration state, X/Telegram credentials, and complete approval-to-delivery behavior were not accessible for a live smoke test.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/railway.json"
        }
      ],
      "low": [
        {
          "id": "FB-25-L1",
          "classification": "Recommendation; performance not measured",
          "summary": "NewsBatches.list reads up to 100 batches by launching a separate read transaction for each, which could become expensive as history grows.",
          "evidence": "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
        }
      ]
    },
    "brokenOrIncomplete": [
      "No confirmed production publishing outage. Queue persistence, shared scheduling concurrency and cross-source URL deduplication are not fully guarded.",
      "The new news-batch cross-batch guard is present and database-tested, but a production approval-to-X/Telegram smoke test was not possible."
    ],
    "previousFindings": [
      {
        "finding": "Cross-batch news article duplicates",
        "status": "Improved",
        "detail": "Added canonical URL comparison, global advisory create lock and Postgres regression coverage on main; generic queue intake remains outside this check."
      },
      {
        "finding": "General queue memory fallback",
        "status": "Still open",
        "detail": "getPrismaClient may return null and buildApp selects MemoryFarmbotRepository."
      },
      {
        "finding": "Manual queue scheduling concurrency",
        "status": "Still open",
        "detail": "News scheduling uses an advisory lock, generic insertion does not."
      },
      {
        "finding": "Retired FarmClaw direct queue route",
        "status": "No longer relevant",
        "detail": "Prior review reported HTTP 410; not treated as an active issue."
      },
      {
        "finding": "Approval records and DB integrity guards",
        "status": "Improved",
        "detail": "Immutable approval/queue guard checks and database tests are present; deployment validation remains unverified."
      },
      {
        "finding": "Queue image reconciliation on retired route",
        "status": "No longer relevant",
        "detail": "Previous finding was tied to a retired intake path."
      }
    ],
    "fixedIssues": [
      "Previous cross-batch duplicate gap is partially fixed: validated/queued news batches now check canonical URLs under a database advisory lock.",
      "Postgres news-batch tests now cover duplicate selection and rejection followed by reuse."
    ],
    "outstandingIssues": [
      "Production memory fallback and false-positive healthcheck",
      "Generic queue ID collision overwrite risk",
      "Cross-path manual scheduling race",
      "Cross-source article deduplication and live deployment validation"
    ],
    "recommendedFixes": [
      "1. Fail closed in production when Postgres is missing/unavailable; make /ready check database connectivity and point Railway healthcheck at /ready.",
      "2. Replace generic queue upsert-on-ID-collision with insert-only or immutable-identity behavior; generate server-side IDs and add a real Postgres collision regression test.",
      "3. Use one shared transaction-level advisory lock for all manual-lane slot allocation paths; add a two-connection concurrency test.",
      "4. Extend canonical URL duplicate policy across independently created queue sources with a defined lookback/retention window.",
      "5. Run a controlled Railway smoke test: migrations, durable queue after restart, approval, X receipt and Telegram destination receipts."
    ],
    "quickWins": [
      "Check /v1/system or equivalent operator status for adapter=postgres and confirm DATABASE_URL is configured.",
      "Add a failing test proving two distinct generic saves cannot overwrite one queue ID.",
      "Assert /ready does not claim readiness with memory fallback in production."
    ],
    "thisWeeksFocus": [
      "Make production queue persistence fail closed and readiness truthful.",
      "Protect generic queue rows from accidental ID reuse.",
      "Serialize manual-lane scheduling and verify with concurrent Postgres tests."
    ],
    "safeToDefer": [
      "N+1 history read optimization until latency is measured.",
      "Cosmetic UI refactors unrelated to queue safety."
    ],
    "checks": [
      "FarmBot main CI completed successfully on 2026-10-24 for a22e7e6 (GitHub Actions run 40123879966).",
      "Reviewed default branch, 8-commit comparison since 784f359, repository source and existing Postgres tests.",
      "No new FarmBot tests executed locally; live Railway configuration and delivery not verified."
    ],
    "references": [
      "https://github.com/classical91/farm-bot/actions/runs/40123879966",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/app.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/repositories/prisma-repository.ts",
      "https://github.com/classical91/farm-bot/blob/main/services/farmbot-api/src/services/news-batches.ts"
    ]
  },
  {
    "id": "weekly-2026-10-18-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit (previously reported)",
    "auditedAt": "2026-10-18",
    "note": "Prior audit summary: at risk; cross-batch duplicates, memory fallback, scheduling concurrency. Previously reported outside dashboard.",
    "overallStatus": "At risk (historical report)",
    "reportSource": "Prior weekly report; not previously committed to this dashboard.",
    "previousFindings": [
      {
        "finding": "Cross-batch news duplicates",
        "status": "Improved",
        "detail": "New guard confirmed on 2026-10-25."
      },
      {
        "finding": "Memory fallback",
        "status": "Still open",
        "detail": "Confirmed on 2026-10-25."
      },
      {
        "finding": "Scheduling concurrency",
        "status": "Still open",
        "detail": "Confirmed on 2026-10-25."
      }
    ]
  },
  {
    "id": "weekly-2026-10-11-farm-bot",
    "project": "FarmBot",
    "type": "Weekly repository audit (previously reported)",
    "auditedAt": "2026-10-11",
    "note": "Prior audit summary: duplicate intake, queue reconciliation and temporary-memory fallback. Previously reported outside dashboard.",
    "overallStatus": "At risk (historical report)",
    "reportSource": "Prior weekly report; not previously committed to this dashboard."
  },
  {
    "project": "Jason's Hub — Media & Trends",
    "type": "Page audit",
    "auditedAt": "2026-10-25T03:54:16Z",
    "note": "Full audit of media-trends.html; 20 findings, fixed in the same pass."
  },
  {
    "project": "Agent Office",
    "type": "Security audit",
    "auditedAt": "2026-09-16",
    "note": "Audit completed; remediation tracked separately."
  },
  {
    "project": "Market Dashboard / TraderClaw",
    "type": "Production data integrity audit",
    "auditedAt": "2026-08-30T02:02:39.735Z",
    "note": "Learning Journal recovery audit; investigation remained partial."
  },
  {
    "project": "Market Dashboard",
    "type": "Strategy parity audit",
    "auditedAt": "2026-08-21T04:42:28Z",
    "note": "Mindset v1 and TradingView parity audit completed."
  },
  {
    "project": "Multiple repositories",
    "type": "Unpublished work audit",
    "auditedAt": "2026-07-29T23:09:47Z",
    "note": "Reviewed local-only and uncommitted Codex work across repositories."
  },
  {
    "id": "flashcards-2026-12-06",
    "project": "Flashcards",
    "type": "GitHub repository audit",
    "auditedAt": "2026-12-06T01:48:31Z",
    "note": "Production storage can report healthy without a database. Build and lint passed. One Vancouver date test failed.",
    "overallStatus": "Needs attention",
    "repository": "classical91/flashcards",
    "defaultBranch": "main",
    "commit": "ecd844d2eb6bffeb24015a6e3d2b8dbca8d0f9a6",
    "scope": "Reviewed the default branch, storage startup and readiness, browser persistence, date logic, dependency runtime requirements, and CI/deployment configuration. Ran local build, lint, tests and a production-mode readiness check. Live Railway and PostgreSQL behavior were outside this review.",
    "reportSource": "On-demand Codex audit requested by the repository owner.",
    "findings": {
      "critical": [],
      "high": [
        {
          "id": "FLASH-H1",
          "classification": "Verified locally",
          "summary": "With NODE_ENV=production, DATABASE_URL unset, and no memory opt-in, the service returns HTTP 200 from /api/health and selects volatile memory storage. The missing-pool path completes before the production check. Railway configuration also has no healthcheck path.",
          "impact": "A misconfigured deployment can accept library changes that disappear after restart.",
          "evidence": "https://github.com/classical91/flashcards/blob/ecd844d2eb6bffeb24015a6e3d2b8dbca8d0f9a6/server.mjs#L69-L158"
        }
      ],
      "medium": [
        {
          "id": "FLASH-M1",
          "classification": "Verified test failure",
          "summary": "The Vancouver Card of the Day test expects a 2026 fall clock change. B.C. kept UTC−7 after March 2026. Node 24 with tzdata 2026e produced the correct local day and failed the stale assertion.",
          "evidence": "https://github.com/classical91/flashcards/blob/ecd844d2eb6bffeb24015a6e3d2b8dbca8d0f9a6/src/lib/__tests__/dailyCardVancouver.test.ts#L38-L44"
        },
        {
          "id": "FLASH-M2",
          "classification": "Verified source finding",
          "summary": "Core library and progress reads access localStorage outside their error handlers. If the browser denies storage access, initialization can throw. Storage write failures are silently ignored, leaving local-only users unaware that edits may not survive reload.",
          "evidence": "https://github.com/classical91/flashcards/blob/ecd844d2eb6bffeb24015a6e3d2b8dbca8d0f9a6/src/lib/storage.ts#L117-L139"
        }
      ],
      "low": [
        {
          "id": "FLASH-L1",
          "classification": "Verified documentation mismatch",
          "summary": "The README lists Node 18+, but the locked ESLint version requires Node 20.19+, 22.13+, or 24+. CI uses Node 20.",
          "evidence": "https://github.com/classical91/flashcards/blob/ecd844d2eb6bffeb24015a6e3d2b8dbca8d0f9a6/README.md#L84-L95"
        }
      ]
    },
    "recommendedFixes": [
      "Reject missing durable storage in production unless memory use is explicitly enabled. Configure Railway to check readiness and add a startup regression test.",
      "Update the Vancouver timezone regression for permanent UTC−7 and align timezone data in CI and production.",
      "Handle blocked local storage reads and tell users when local persistence fails.",
      "Document the supported Node versions."
    ],
    "checks": [
      "Node 24.22.3 and tzdata 2026e. npm ci, production build and lint passed. Tests: 335 passed, 1 failed.",
      "Local production-mode health check with DATABASE_URL unset and ALLOW_MEMORY_STORAGE absent returned HTTP 200 and reported memory storage.",
      "B.C. timezone change: https://news.gov.bc.ca/releases/2026AG0013-000209."
    ]
  },
  {
    "id": "nightwave-ai-music-2026-12-31-site",
    "project": "Nightwave AI Music",
    "repository": "classical91/nightwave-ai-music",
    "type": "Site and design audit",
    "auditedAt": "2026-12-31",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The design review covered seven workspaces. The site audit also identified issues with access control, autosave, audio playback and job recovery.",
    "overallStatus": "Design changes merged · site fixes proposed in #33",
    "references": [
      "https://github.com/classical91/nightwave-ai-music/pull/32",
      "https://github.com/classical91/nightwave-ai-music/pull/33"
    ]
  },
  {
    "id": "market-dashboard-2026-12-26-trades",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Active Trades audit",
    "auditedAt": "2026-12-26",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "Three phases covered execution levels, risk, evidence for trade direction and market indicators. The combined fixes landed in #625.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/623",
      "https://github.com/classical91/market-dashboard/pull/625"
    ]
  },
  {
    "id": "market-dashboard-2026-12-21-replay",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Pattern Scanner validation",
    "auditedAt": "2026-12-21",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review reproduced all 451 resolved scores. Live signals matched replay after the December 12 fixes. A scanning interruption caused missed and delayed signals.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/603",
      "https://github.com/classical91/market-dashboard/pull/615"
    ]
  },
  {
    "id": "youtube-claw-2026-12-19-app",
    "project": "YouTube Claw",
    "repository": "classical91/youtube-claw",
    "type": "Application audit",
    "auditedAt": "2026-12-19",
    "coverage": "app",
    "note": "The audit confirmed 11 findings across sign-in, draft storage, uploads and CI. The initial fixes covered 10. A follow-up addressed upload visibility and backup restoration.",
    "references": [
      "https://github.com/classical91/youtube-claw/pull/64",
      "https://github.com/classical91/youtube-claw/pull/80"
    ]
  },
  {
    "id": "archeology-2026-12-13-peoples",
    "project": "Archeology",
    "repository": "classical91/archeology",
    "type": "Peoples & Figures navigation audit",
    "auditedAt": "2026-12-13",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The random entry button now respects filters, avoids recent picks and distinguishes entries from site-wide random reads.",
    "references": [
      "https://github.com/classical91/archeology/pull/81"
    ]
  },
  {
    "id": "market-dashboard-2026-12-13-gann",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Gann Intelligence audit",
    "auditedAt": "2026-12-13",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review reproduced four issues involving stale labels, cache growth, shared settings and inflated backtest counts.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/593"
    ]
  },
  {
    "id": "spirituality-2026-12-12-atlas",
    "project": "Spirituality",
    "repository": "classical91/spirituality",
    "type": "Sacred Moral Atlas audit",
    "auditedAt": "2026-12-12",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review covered source attribution, filters, tables, accessibility and CSV export. Follow-up work addressed navigation, duplicate entries and CSV safety.",
    "references": [
      "https://github.com/classical91/spirituality/pull/227",
      "https://github.com/classical91/spirituality/pull/234",
      "https://github.com/classical91/spirituality/pull/240"
    ]
  },
  {
    "id": "main-hub-2026-12-12-media",
    "project": "Main Hub",
    "repository": "classical91/main-hub",
    "type": "Media & Trends page audit",
    "auditedAt": "2026-12-12",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The follow-up review covered accessibility and page behavior. The fixes also added response headers across the site.",
    "references": [
      "https://github.com/classical91/main-hub/pull/338"
    ]
  },
  {
    "id": "market-dashboard-2026-12-12-scanner",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Pattern Scanner accuracy audit",
    "auditedAt": "2026-12-12",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review identified duplicate breakout alerts and tied pivots. Follow-up tests compared results across tokens, trading costs and spot versus futures data.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/585",
      "https://github.com/classical91/market-dashboard/pull/586",
      "https://github.com/classical91/market-dashboard/pull/588"
    ]
  },
  {
    "id": "diet-plan-2026-12-11-app",
    "project": "NutriMind",
    "repository": "classical91/diet-plan",
    "type": "Server, sync and planner audit",
    "auditedAt": "2026-12-11",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review covered files served by the app, AI usage limits, database recovery and unsynced edits. Follow-ups addressed error handling, TLS and the medical disclaimer.",
    "references": [
      "https://github.com/classical91/diet-plan/pull/129",
      "https://github.com/classical91/diet-plan/pull/130",
      "https://github.com/classical91/diet-plan/pull/131"
    ]
  },
  {
    "id": "market-dashboard-2026-12-11-youtube",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "YouTube Intelligence integration audit",
    "auditedAt": "2026-12-11",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review checked playback ordering across devices, library permissions and publication dates.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/577"
    ]
  },
  {
    "id": "agent-office-2026-12-06-production",
    "project": "Agent Office",
    "repository": "classical91/agent-office",
    "type": "Production and security audit",
    "auditedAt": "2026-12-06",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review covered database recovery, shutdown, health checks, HTTP headers, caching and calendar access. The linked changes address the findings in code.",
    "references": [
      "https://github.com/classical91/agent-office/pull/306",
      "https://github.com/classical91/agent-office/pull/309",
      "https://github.com/classical91/agent-office/pull/310"
    ]
  },
  {
    "id": "main-hub-2026-12-06-app",
    "project": "Main Hub",
    "repository": "classical91/main-hub",
    "type": "Application and deployment audit",
    "auditedAt": "2026-12-06",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review covered browser tests, cache clearing on lock and login redirects. The report also identified configuration checks for production.",
    "overallStatus": "Production checks listed in #323",
    "references": [
      "https://github.com/classical91/main-hub/pull/323"
    ]
  },
  {
    "id": "archeology-2026-11-27-sources",
    "project": "Archeology",
    "repository": "classical91/archeology",
    "type": "Sources, dates and map audit",
    "auditedAt": "2026-11-27",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review checked references for 51 featured sites and five tentative locations. Four locations were resolved and Llactapata remained under review.",
    "references": [
      "https://github.com/classical91/archeology/pull/13"
    ]
  },
  {
    "id": "market-dashboard-2026-11-16-calendar",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Macro Calendar data audit",
    "auditedAt": "2026-11-16",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review traced sample events appearing during feed failures and future events missing from the schedule.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/405"
    ]
  },
  {
    "id": "flashcards-2026-11-09-daily",
    "project": "Flashcards",
    "repository": "classical91/flashcards",
    "type": "Card of the Day audit",
    "auditedAt": "2026-11-09",
    "coverage": "scoped",
    "note": "The review identified inconsistent daily card selection. The follow-up covered library changes, asynchronous updates and local storage reads.",
    "references": [
      "https://github.com/classical91/flashcards/pull/109"
    ]
  },
  {
    "id": "spirituality-2026-11-09-codex",
    "project": "Spirituality",
    "repository": "classical91/spirituality",
    "type": "Demonology Atlas and Codex audit",
    "auditedAt": "2026-11-09",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review checked article classifications, sources and gaps in the index. The expansion added Codex cards for all 72 Goetic spirits.",
    "references": [
      "https://github.com/classical91/spirituality/pull/228"
    ]
  },
  {
    "id": "spirituality-2026-10-23-site",
    "project": "Spirituality",
    "repository": "classical91/spirituality",
    "type": "Whole-site audit",
    "auditedAt": "2026-10-23",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review tested 480 URLs at desktop and mobile widths, checked portal accessibility and examined storage, response headers and bundles.",
    "references": [
      "https://github.com/classical91/spirituality/pull/219",
      "https://github.com/classical91/spirituality/pull/218"
    ]
  },
  {
    "id": "market-dashboard-2026-10-14-handoff",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "FarmClaw integration audit",
    "auditedAt": "2026-10-14",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The dashboard review found that damaged stores could appear empty and that writes needed stronger durability guarantees.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/342"
    ]
  },
  {
    "id": "market-dashboard-2026-10-06-reporter",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Reporter workflow audit",
    "auditedAt": "2026-10-06",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The first phase checked retries and status changes in the Reporter news log before integration with FarmBot.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/330"
    ]
  },
  {
    "id": "farm-bot-2026-09-26-settings",
    "project": "FarmBot",
    "repository": "classical91/farm-bot",
    "type": "Settings page audit",
    "auditedAt": "2026-09-26",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review checked every Settings control and found four issues, including saves that appeared successful after a failure.",
    "references": [
      "https://github.com/classical91/farm-bot/pull/127"
    ]
  },
  {
    "id": "market-dashboard-2026-09-24-oi",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Open interest accuracy audit",
    "auditedAt": "2026-09-24",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review checked market coverage, contract rolls and whether consecutive observations could be compared.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/318"
    ]
  },
  {
    "id": "farm-bot-2026-09-23-queue",
    "project": "FarmBot",
    "repository": "classical91/farm-bot",
    "type": "Queue bulk actions audit",
    "auditedAt": "2026-09-23",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review found that the active filter affected bulk actions and their counts. The fixes also made actions wait for server results.",
    "references": [
      "https://github.com/classical91/farm-bot/pull/113"
    ]
  },
  {
    "id": "spirituality-2026-09-10-site",
    "project": "Spirituality",
    "repository": "classical91/spirituality",
    "type": "Application audit",
    "auditedAt": "2026-09-10",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review covered navigation, dependencies, caching, CI, search and portal loading. A later change reduced the Wisdom Atlas bundle.",
    "references": [
      "https://github.com/classical91/spirituality/pull/205",
      "https://github.com/classical91/spirituality/pull/206",
      "https://github.com/classical91/spirituality/pull/208",
      "https://github.com/classical91/spirituality/pull/211"
    ]
  },
  {
    "id": "flashcards-2026-08-31-sync",
    "project": "Flashcards",
    "repository": "classical91/flashcards",
    "type": "Sync and study workflow audit",
    "auditedAt": "2026-08-31",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review covered conflicting edits, backups, deck shuffling, card search and spaced repetition.",
    "references": [
      "https://github.com/classical91/flashcards/pull/60"
    ]
  },
  {
    "id": "market-dashboard-2026-08-25-ledger",
    "project": "Market Dashboard",
    "repository": "classical91/market-dashboard",
    "type": "Broadcast ledger audit",
    "auditedAt": "2026-08-25",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review compared the broadcast and news ledger with its documented behavior and identified gaps in delivery tracking.",
    "references": [
      "https://github.com/classical91/market-dashboard/pull/228"
    ]
  },
  {
    "id": "farm-bot-2026-06-21-security",
    "project": "FarmBot",
    "repository": "classical91/farm-bot",
    "type": "Security audit",
    "auditedAt": "2026-06-21",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review covered queue access and credential handling. Follow-up work added type checking and CI and improved clipboard handling.",
    "references": [
      "https://github.com/classical91/farm-bot/pull/12",
      "https://github.com/classical91/farm-bot/pull/13"
    ]
  },
  {
    "id": "workout-tracker-2026-06-15-app",
    "project": "Workout Tracker",
    "repository": "classical91/workout-tracker",
    "type": "Application audit",
    "auditedAt": "2026-06-15",
    "dateBasis": "documentedBy",
    "coverage": "app",
    "note": "The review ran lint and a production build. It identified repeated timer setup and duplicate workout completion logs.",
    "references": [
      "https://github.com/classical91/workout-tracker/pull/30"
    ]
  },
  {
    "id": "diet-plan-2026-06-10-nutrition",
    "project": "NutriMind",
    "repository": "classical91/diet-plan",
    "type": "Nutrition data audit",
    "auditedAt": "2026-06-10",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review found conflicting nutrient values and inconsistent units and spelling across the site.",
    "references": [
      "https://github.com/classical91/diet-plan/pull/55"
    ]
  },
  {
    "id": "workout-tracker-2026-05-24-build",
    "project": "Workout Tracker",
    "repository": "classical91/workout-tracker",
    "type": "Build and deployment review",
    "auditedAt": "2026-05-24",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review covered the main React component, build scripts and the Docker and Railway deployment paths.",
    "references": [
      "https://github.com/classical91/workout-tracker/pull/1",
      "https://github.com/classical91/workout-tracker/pull/5"
    ]
  },
  {
    "id": "natal-affirmations-2026-05-21-copy",
    "project": "Natal Affirmations",
    "repository": "classical91/natal-affirmations",
    "type": "Affirmation wording audit",
    "auditedAt": "2026-05-21",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The editorial review changed future-tense affirmations to present tense. Its scope was limited to wording.",
    "references": [
      "https://github.com/classical91/natal-affirmations/commit/a3eacfd79e02e3bcc5fc113909f7a9d3bf148863"
    ]
  },
  {
    "id": "youtube-claw-2026-05-19-deploy",
    "project": "YouTube Claw",
    "repository": "classical91/youtube-claw",
    "type": "Deployment and runtime audit",
    "auditedAt": "2026-05-19",
    "dateBasis": "documentedBy",
    "coverage": "scoped",
    "note": "The review identified a missing database migration, incorrect video paths and media responses that loaded entire videos into memory.",
    "references": [
      "https://github.com/classical91/youtube-claw/pull/23"
    ]
  }
];
