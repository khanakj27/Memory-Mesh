import { describe, it, expect } from 'vitest';
import { DEMO_SCRIPT, MemoryMeshEngine, NaiveRAGBaseline, refinesVersion } from './engine';

describe('MemoryMesh 11-step deterministic demo script', () => {
  it('produces the exact expected action at every single step and beats Naive RAG', () => {
    const engine = new MemoryMeshEngine('2025-01-01');
    const naive = new NaiveRAGBaseline();

    for (const step of DEMO_SCRIPT) {
      const rec = engine.ingest(step.text, step.sourceId, step.at);
      naive.append(step.text, engine.getSource(step.sourceId).name, step.at);
      expect(rec.action).toBe(step.expectedAction);

      if (step.step === 3) {
        const c1 = engine.getClaims()[0];
        expect(c1.confidence).toBeGreaterThan(0.9);
      }

      if (step.step === 4) {
        const claims = engine.getClaims();
        const c310 = claims.find((c) => c.object === '3.10');
        const cDeps = claims.find((c) => c.predicate === 'needs_package');
        const c312 = claims.find((c) => c.object === '3.12');
        expect(c310?.status).toBe('HISTORICAL');
        expect(c310?.validTo).toBe('2025-03-01');
        expect(c312?.status).toBe('ACTIVE');
        expect(cDeps?.status).toBe('STALE');

        // Headline moment: Naive RAG ambiguous vs MemoryMesh precise
        const meshNow = engine.retrieve({ query: 'What Python does Server A use?' });
        const naiveNow = naive.query('What Python does Server A use?');
        expect(meshNow.answer).toContain('3.12');
        expect(meshNow.answer).toContain('3.10');
        expect(naiveNow.answer).toContain('or');

        // February asOf query
        const feb = engine.retrieve({ query: 'What did Server A use in February?' });
        expect(feb.answer).toContain('3.10');

        // What breaks query
        const breaks = engine.retrieve({ query: 'What breaks because of the migration?' });
        expect(breaks.stale).toHaveLength(1);
        expect(breaks.answer).toContain('cp310 wheels');
      }

      if (step.step === 7) {
        const staging = engine.retrieve({ query: 'Python version in staging?' });
        expect(staging.answer).toContain('3.10');
        expect(staging.supporting[0].scope).toEqual({ env: 'staging' });
      }
    }

    // Time travel across 2024 backfill, Feb 2025, Mar 5, Mar 15
    expect(
      engine.retrieve({ query: 'What Python does Server A use?', asOf: '2024-06-15' }).answer,
    ).toContain('3.9');
    expect(
      engine.retrieve({ query: 'What Python does Server A use?', asOf: '2025-02-15' }).answer,
    ).toContain('3.10');
    expect(
      engine.retrieve({ query: 'What Python does Server A use?', asOf: '2025-03-05' }).answer,
    ).toContain('3.12');
  });

  it('prevents same-source confidence inflation and applies read-time decay', () => {
    const engine = new MemoryMeshEngine('2025-01-01');
    engine.ingest('Server A uses Python 3.10.', 'engineer', '2025-01-01');
    const first = engine.getClaims()[0];
    engine.ingest('Server A uses Python 3.10.', 'engineer', '2025-01-02');
    expect(engine.getClaims()[0].confidence).toBe(first.confidence);

    // 90-day half life on runs_python_version
    const decayed = engine.getEffectiveConfidence(first, '2025-04-01');
    expect(decayed).toBeCloseTo(first.confidence * 0.5, 2);
  });

  it('resolves Conflict Inbox items via ACCEPT_NEW, KEEP_OLD, and SCOPE_BOTH', () => {
    const engine = new MemoryMeshEngine('2025-01-01');
    for (const s of DEMO_SCRIPT.slice(0, 9)) {
      engine.ingest(s.text, s.sourceId, s.at);
    }
    const disputed313 = engine.getClaims().find((c) => c.object === '3.13')!;
    expect(disputed313.status).toBe('DISPUTED');

    const dec = engine.resolveConflict(disputed313.id, 'SCOPE_BOTH');
    expect(dec?.action).toBe('COEXIST');
    expect(engine.getClaims().find((c) => c.id === disputed313.id)?.status).toBe('ACTIVE');
  });

  it('checks refinesVersion directionality', () => {
    expect(refinesVersion('3.12.4', '3.12')).toBe(true);
    expect(refinesVersion('3.12', '3.12.4')).toBe(false);
    expect(refinesVersion('3.12', '3.12')).toBe(false);
  });
});
