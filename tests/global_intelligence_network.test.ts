import { describe, it, expect } from 'vitest';
import {
  GLOBAL_ECONOMIC_CATEGORIES,
  GLOBAL_INTELLIGENCE_SOURCES,
  OVERSIGHT_AI_ROLES,
  SEARCH_DISCOVERY_ENGINES,
  SOURCE_FAMILIES,
  SPECIALIZED_RESEARCH_AGENTS,
  TRACK_TRICK_VERIFICATION_PERIMETER,
  analyzeSourceIndependence,
  auditMarketplaceChannels,
  detectDuplicateSources,
  getSourceRole,
  resolveIntelligenceForQuery,
  type SourceClaim,
  type VerificationStatus,
} from '../src/lib/globalIntelligenceNetwork';
import { COUNTRY_MARKETPLACES } from '../src/lib/externalMarketplaces';

const VALID_STATUSES: ReadonlySet<VerificationStatus> = new Set([
  'Verificato',
  'Parzialmente verificato',
  'Non verificato',
  'Non disponibile',
  'Accesso a pagamento',
  'Accesso su autorizzazione',
]);

describe('Global Independent Intelligence Network', () => {
  it('copre esattamente 6 famiglie A-F, 35 categorie economiche, 4 ruoli AI e 16 agenti specializzati', () => {
    expect(SOURCE_FAMILIES).toHaveLength(6);
    expect(SOURCE_FAMILIES.map((f) => f.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);

    expect(GLOBAL_ECONOMIC_CATEGORIES).toHaveLength(35);
    expect(GLOBAL_ECONOMIC_CATEGORIES.map((c) => c.number)).toEqual(
      Array.from({ length: 35 }, (_, i) => i + 1)
    );

    const uncovered = GLOBAL_ECONOMIC_CATEGORIES.filter((c) => c.appCoverageStatus === 'scoperta');
    expect(uncovered.length).toBeGreaterThanOrEqual(20);

    expect(OVERSIGHT_AI_ROLES).toHaveLength(4);
    expect(OVERSIGHT_AI_ROLES.map((r) => r.code)).toEqual(['AI 1', 'AI 2', 'AI 3', 'AI 4']);

    expect(SPECIALIZED_RESEARCH_AGENTS).toHaveLength(16);
    for (const agent of SPECIALIZED_RESEARCH_AGENTS) {
      expect(agent.canDeclareFinalConclusion).toBe(false);
      expect(agent.feedsAiRoles.length).toBeGreaterThan(0);
      expect(agent.sourceFamilies.length).toBeGreaterThan(0);
    }
  });

  it('include gli 8 motori di ricerca core richiesti + 4 open/indipendenti marcati NON fonti di verità', () => {
    const core = SEARCH_DISCOVERY_ENGINES.filter((e) => e.isCoreRequested);
    const openOrExtra = SEARCH_DISCOVERY_ENGINES.filter((e) => !e.isCoreRequested);

    expect(core).toHaveLength(8);
    expect(openOrExtra).toHaveLength(4);
    expect(core.map((e) => e.id).sort()).toEqual([
      'bing_search',
      'brave_search',
      'exa',
      'firecrawl',
      'google_search',
      'serpapi',
      'tavily',
      'you_com',
    ]);

    for (const engine of SEARCH_DISCOVERY_ENGINES) {
      expect(engine.isTruthSource).toBe(false);
      expect(VALID_STATUSES.has(engine.accessStatus)).toBe(true);
      expect(VALID_STATUSES.has(engine.verificationStatus)).toBe(true);
    }
  });

  it('garantisce che ogni fonte del catalogo abbia tutti i 25 campi obbligatori valorizzati e stati onesti', () => {
    expect(GLOBAL_INTELLIGENCE_SOURCES.length).toBeGreaterThanOrEqual(20);

    const seenIds = new Set<string>();
    const familiesCovered = new Set<string>();

    for (const src of GLOBAL_INTELLIGENCE_SOURCES) {
      expect(seenIds.has(src.id)).toBe(false);
      seenIds.add(src.id);
      familiesCovered.add(src.family);

      const nonEmptyStrings = [
        src.name,
        src.subType,
        src.country,
        src.beneficialOwner,
        src.funders,
        src.corporateLinks,
        src.informationType,
        src.availableDataTypes,
        src.technicalDocsUrl,
        src.endpointUrl,
        src.authSystem,
        src.rateLimits,
        src.licenseAndRights,
        src.updateFrequency,
        src.acquisitionMethod,
        src.conflictsOfInterest,
        src.limitationsAndGaps,
      ];
      for (const val of nonEmptyStrings) {
        expect(typeof val).toBe('string');
        expect(val.trim().length).toBeGreaterThan(0);
      }

      expect(src.geographicCoverage.length).toBeGreaterThan(0);
      expect(src.sectors.length).toBeGreaterThan(0);
      expect(src.independentVerificationSources.length).toBeGreaterThan(0);

      expect(VALID_STATUSES.has(src.pricingAvailability)).toBe(true);
      expect(VALID_STATUSES.has(src.originalDocsAvailability)).toBe(true);
      expect(VALID_STATUSES.has(src.officialApi)).toBe(true);
      expect(VALID_STATUSES.has(src.accessCost)).toBe(true);
      expect(VALID_STATUSES.has(src.documentaryReliability)).toBe(true);
    }

    expect(familiesCovered.size).toBe(6);
  });

  it('evita il falso consenso: 5 siti che ripubblicano la stessa origine valgono 1 sola conferma indipendente e segnala contraddizioni numeriche >15%', () => {
    const sharedClaims: SourceClaim[] = [
      {
        claimId: 'c1',
        sourceId: 'press_origin',
        sourceName: 'Comunicato Originale Azienda X',
        originalSourceId: 'origin_press_2026',
        isOriginalSource: true,
        publishedAt: '2026-10-01',
        acquiredAt: '2026-10-02',
        supportingDocument: 'https://example.org/comunicato.pdf',
        statement: 'Costo medio dichiarato 100 EUR',
        numericValue: 100,
      },
      {
        claimId: 'c2',
        sourceId: 'blog_a',
        sourceName: 'Portale A',
        originalSourceId: 'origin_press_2026',
        isOriginalSource: false,
        publishedAt: '2026-10-01',
        acquiredAt: '2026-10-03',
        statement: 'Ripreso da comunicato: 100 EUR',
        numericValue: 100,
      },
      {
        claimId: 'c3',
        sourceId: 'blog_b',
        sourceName: 'Portale B',
        originalSourceId: 'origin_press_2026',
        isOriginalSource: false,
        publishedAt: '2026-10-02',
        acquiredAt: '2026-10-03',
        statement: 'Ripreso da comunicato: 102 EUR',
        numericValue: 102,
      },
      {
        claimId: 'c4',
        sourceId: 'blog_c',
        sourceName: 'Portale C',
        originalSourceId: 'origin_press_2026',
        isOriginalSource: false,
        acquiredAt: '2026-10-04',
        statement: 'Ripreso con stima gonfiata: 150 EUR',
        numericValue: 150,
      },
      {
        claimId: 'c5',
        sourceId: 'blog_d',
        sourceName: 'Portale D',
        originalSourceId: 'origin_press_2026',
        isOriginalSource: false,
        acquiredAt: '2026-10-04',
        statement: 'Ripreso da comunicato: 100 EUR',
        numericValue: 100,
      },
    ];

    const reports = analyzeSourceIndependence(sharedClaims);
    expect(reports).toHaveLength(1);
    expect(reports[0].independentConfirmationsCount).toBe(1);
    expect(reports[0].totalClaims).toBe(5);
    expect(reports[0].originalSourceName).toBe('Comunicato Originale Azienda X');
    expect(reports[0].secondarySources).toHaveLength(4);
    expect(reports[0].supportingDocuments).toContain('https://example.org/comunicato.pdf');
    expect(reports[0].publishedAtDates).toEqual(['2026-10-01', '2026-10-02']);
    expect(reports[0].acquiredAtDates).toEqual(['2026-10-02', '2026-10-03', '2026-10-04']);
    expect(reports[0].independenceLevel).toBe('bassa');
    expect(reports[0].contradictions.length).toBe(1);
  });

  it('separa nettamente i canali commerciali/marketplace dalle fonti informative e distingue i portali UE distinti', () => {
    const infoDuplicates = detectDuplicateSources(GLOBAL_INTELLIGENCE_SOURCES);
    expect(infoDuplicates).toHaveLength(0);
    expect(infoDuplicates.some((d) => d.normalizedKey.includes('ebay'))).toBe(false);
    expect(infoDuplicates.some((d) => d.normalizedKey === 'ec.europa.eu')).toBe(false);

    const commercialEntries = GLOBAL_INTELLIGENCE_SOURCES.filter(
      (s) => getSourceRole(s) === 'canale_commerciale'
    );
    expect(commercialEntries.map((s) => s.id).sort()).toEqual([
      'src_comm_b2b_wholesale',
      'src_comm_external_marketplaces',
    ]);

    const marketplacesAudit = auditMarketplaceChannels(COUNTRY_MARKETPLACES);
    const ebayEntry = marketplacesAudit.find((m) => m.normalizedDomain === 'ebay.com');
    expect(ebayEntry).toBeDefined();
    expect(ebayEntry!.countries.length).toBeGreaterThan(1);
    expect(ebayEntry!.note).toContain('NON fonte informativa');

    const electronicsPlan = resolveIntelligenceForQuery('computer laptop smartphone', '');
    expect(electronicsPlan.relevantSources.every((s) => getSourceRole(s) === 'fonte_informativa')).toBe(true);
    expect(electronicsPlan.commercialChannels.every((s) => getSourceRole(s) === 'canale_commerciale')).toBe(true);
    expect(electronicsPlan.commercialChannels.length).toBeGreaterThan(0);
  });

  it('risolve correttamente settori precedentemente scoperti e la categoria fallback 35', () => {
    const petPlan = resolveIntelligenceForQuery('crocchette cane veterinario', 'Milano');
    expect(petPlan.matchedCategories.some((c) => c.id === 'cat_01_animali_veterinaria')).toBe(true);
    expect(petPlan.hasUncoveredAppCategory).toBe(true);
    expect(petPlan.activeAgents.some((a) => a.id === 'local_market_intelligence')).toBe(true);

    const energyPlan = resolveIntelligenceForQuery('bolletta gas luce tariffa', '');
    expect(energyPlan.matchedCategories.some((c) => c.id === 'cat_03_energia_carburanti')).toBe(true);
    expect(energyPlan.hasUncoveredAppCategory).toBe(true);
    expect(energyPlan.activeAgents.some((a) => a.id === 'service_intelligence')).toBe(true);

    const pharmaPlan = resolveIntelligenceForQuery('farmaci integratori vitamina', '');
    expect(pharmaPlan.matchedCategories.some((c) => c.id === 'cat_06_farmaci_dispositivi_medici')).toBe(true);

    const flightPlan = resolveIntelligenceForQuery('volo aereo biglietto', '');
    expect(flightPlan.matchedCategories.some((c) => c.id === 'cat_07_trasporti_logistica')).toBe(true);

    const bankPlan = resolveIntelligenceForQuery('mutuo banca conto corrente', '');
    expect(bankPlan.matchedCategories.some((c) => c.id === 'cat_09_immobiliare_mutui')).toBe(true);
    expect(bankPlan.matchedCategories.some((c) => c.id === 'cat_11_banche_servizi_finanziari')).toBe(true);

    const fallbackPlan = resolveIntelligenceForQuery('zxqwkjhgfd');
    expect(fallbackPlan.matchedCategories).toHaveLength(1);
    expect(fallbackPlan.matchedCategories[0].id).toBe('cat_35_altre_categorie');

    const promptCtx = petPlan.toPromptContext();
    expect(promptCtx.matchedCategories.length).toBeGreaterThan(0);
    expect(promptCtx.activeAgents.length).toBeGreaterThan(0);
    expect(promptCtx.hasUncoveredAppCategory).toBe(true);

    expect(TRACK_TRICK_VERIFICATION_PERIMETER.included.length).toBe(4);
    expect(TRACK_TRICK_VERIFICATION_PERIMETER.excluded.some((e) => e.toLowerCase().includes('costi aziendali interni'))).toBe(true);
    expect(TRACK_TRICK_VERIFICATION_PERIMETER.included.some((i) => i.toLowerCase().includes('rietichettatura'))).toBe(true);
    expect(TRACK_TRICK_VERIFICATION_PERIMETER.excluded.some((e) => e.toLowerCase().includes('ai'))).toBe(true);
    expect(petPlan.uncertaintyNotices.some((n) => n.toLowerCase().includes('questa stessa ai'))).toBe(true);
  });
});
