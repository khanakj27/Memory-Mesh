# MemoryMesh — Conflict-Aware Long-Term AI Memory

**Problem:** Naive RAG appends text chunks blindly, returning outdated, duplicated, contradictory, or low-trust facts.
**Approach:** `src/engine.ts` stores structured bitemporal claims, classifies relations, resolves conflicts via explicit rules (R1–R10) + supersede scoring, and cascades truth maintenance (`STALE`) across `dependsOn` edges.
**Run:** `npm install && npm test && npm run dev` (opens locally on `http://localhost:5173`, 100% offline with zero API keys).

**6 Deliverables Mapped to 5 Tabs:**
1. **Memory Graph** -> *Memory Graph* tab (React Flow graph with status colors, typed edges, and provenance drawer).
2. **Contradiction Engine** -> *Live Console* tab (animated Decision Feed with action badges, rules, and score bars) + *Conflict Inbox* tab.
3. **Temporal Reasoning** -> *Timeline + Time Travel* tab (swim-lane validity bars + `asOf` date slider).
4. **Provenance Tracker** -> *Ask* tab Provenance Panel + clickable node/claim side drawer (source, trust, quote, timestamp).
5. **Context-Aware Retrieval** -> *Ask* tab (preset queries, scope filter, `asOf` date, historical/disputed panels, and `"Why this answer"` trace).
6. **Conflicting Info Demo** -> *Live Console* `"Load demo script"` 11-step walkthrough vs side-by-side Naive RAG baseline.
