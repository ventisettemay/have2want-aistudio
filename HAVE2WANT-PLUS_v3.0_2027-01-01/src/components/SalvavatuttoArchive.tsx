import React, { useState, useRef, useEffect } from "react";
import { SalvavatuttoGuide } from "../types";
import {
  Archive,
  Plus,
  Search,
  Shield,
  ThumbsUp,
  Clock,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  X
} from "lucide-react";

interface SalvavatuttoArchiveProps {
  guides: SalvavatuttoGuide[];
  onAddGuide: (guide: SalvavatuttoGuide) => void;
  onUpvoteGuide?: (guideId: string) => void;
  onRedirectToDefiancePulse?: () => void;
}

const SALVAVATUTTO_SYNONYMS: Record<string, string[]> = {
  bici: ["bicicletta", "ciclo", "gomma", "ruota", "catena", "freni"],
  cibo: ["alimenti", "conservare", "barattoli", "orto", "frutta", "ortaggi"],
  acqua: ["potabilizzare", "filtro", "risparmio", "idraulica", "perdita"],
  luce: ["energia", "solare", "batteria", "risparmio", "elettrico"],
  soccorso: ["salute", "ferita", "emergenza", "sicurezza", "primo"],
  riparare: ["aggiustare", "manutenzione", "fai", "restauro", "utensili"],
};

export const SalvavatuttoArchive: React.FC<SalvavatuttoArchiveProps> = ({
  guides,
  onAddGuide,
  onUpvoteGuide,
  onRedirectToDefiancePulse,
}) => {
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [expandedGuideId, setExpandedGuideId] = useState<string | null>("salv-1");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Barra categorie rotante con scorrimento orizzontale automatico
  const catBarRef = useRef<HTMLDivElement | null>(null);
  const [isCatAutoScroll, setIsCatAutoScroll] = useState(true);
  const [isCatHovered, setIsCatHovered] = useState(false);
  const catDirectionRef = useRef(1);
  const catPausedEdgeRef = useRef(false);
  const catPauseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isCatAutoScroll || isCatHovered) return;
    const intervalId = setInterval(() => {
      const el = catBarRef.current;
      if (!el || catPausedEdgeRef.current) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;

      el.scrollLeft += catDirectionRef.current * 0.75;

      if (el.scrollLeft >= maxScroll - 1 && catDirectionRef.current > 0) {
        catPausedEdgeRef.current = true;
        if (catPauseTimeoutRef.current) clearTimeout(catPauseTimeoutRef.current);
        catPauseTimeoutRef.current = setTimeout(() => {
          catDirectionRef.current = -1;
          catPausedEdgeRef.current = false;
        }, 1200);
      } else if (el.scrollLeft <= 1 && catDirectionRef.current < 0) {
        catPausedEdgeRef.current = true;
        if (catPauseTimeoutRef.current) clearTimeout(catPauseTimeoutRef.current);
        catPauseTimeoutRef.current = setTimeout(() => {
          catDirectionRef.current = 1;
          catPausedEdgeRef.current = false;
        }, 1200);
      }
    }, 24);

    return () => {
      clearInterval(intervalId);
      if (catPauseTimeoutRef.current) {
        clearTimeout(catPauseTimeoutRef.current);
        catPauseTimeoutRef.current = null;
      }
      catPausedEdgeRef.current = false;
    };
  }, [isCatAutoScroll, isCatHovered]);

  // Form State
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Autonomia & Alimentazione");
  const [newSummary, setNewSummary] = useState("");
  const [newStepsText, setNewStepsText] = useState("");
  const [newAuthor, setNewAuthor] = useState("Autore Locale");
  const [newTags, setNewTags] = useState("");

  const filteredGuides = React.useMemo(() => {
    const base = guides.filter((g) => selectedCategory === "ALL" || g.category === selectedCategory);
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return base;

    const rawTokens = trimmed.split(/\s+/).filter((t) => t.length >= 2);
    const expandedTokens = new Set<string>(rawTokens);
    rawTokens.forEach((tok) => {
      Object.entries(SALVAVATUTTO_SYNONYMS).forEach(([root, syns]) => {
        if (tok.includes(root) || syns.some((s) => s.includes(tok) || tok.includes(s))) {
          expandedTokens.add(root);
          syns.forEach((s) => expandedTokens.add(s));
        }
      });
    });

    const scored = base
      .map((g) => {
        const titleL = (g.title || "").toLowerCase();
        const summaryL = (g.summary || "").toLowerCase();
        const catL = (g.category || "").toLowerCase();
        const tagsL = (g.tags || []).join(" ").toLowerCase();
        const stepsL = (g.steps || []).join(" ").toLowerCase();

        let score = 0;
        if (titleL.includes(trimmed)) score += 12;
        if (summaryL.includes(trimmed)) score += 6;
        if (tagsL.includes(trimmed)) score += 8;

        expandedTokens.forEach((tok) => {
          const isDirect = rawTokens.includes(tok);
          const mult = isDirect ? 1 : 0.45;
          if (titleL.includes(tok)) score += 5 * mult;
          if (tagsL.includes(tok)) score += 4 * mult;
          if (catL.includes(tok)) score += 3 * mult;
          if (summaryL.includes(tok)) score += 2 * mult;
          if (stepsL.includes(tok)) score += 1.5 * mult;
        });

        return { guide: g, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.guide.upvotes - a.guide.upvotes);

    return scored.map((s) => s.guide);
  }, [guides, selectedCategory, searchQuery]);

  const handleCreateGuide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newSummary.trim()) return;

    const steps = newStepsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const newGuide: SalvavatuttoGuide = {
      id: `salv-${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      summary: newSummary.trim(),
      steps: steps.length > 0 ? steps : ["Passaggio 1: Segui le indicazioni della guida."],
      author: newAuthor.trim() || "Autore Locale",
      upvotes: 1,
      readTimeMin: Math.max(2, Math.round(newSummary.length / 100)),
      lastUpdated: "Oggi",
      tags: newTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      isEssential: false,
    };

    onAddGuide(newGuide);
    setExpandedGuideId(newGuide.id);
    setIsModalOpen(false);

    setNewTitle("");
    setNewSummary("");
    setNewStepsText("");
    setNewTags("");
  };

  return (
    <div className="space-y-5">
      {/* Banner compatto + Redirect verso DEFIANCE PULSE */}
      <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Guide Pratiche &amp; Riparazioni
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400">
              Tutorial essenziali di riuso, manutenzione e autonomia locale.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onRedirectToDefiancePulse && (
              <button
                type="button"
                id="btn-salvavatutto-redirect-defiance"
                onClick={onRedirectToDefiancePulse}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs sm:text-sm transition-colors cursor-pointer"
              >
                <span>Apri in DEFIANCE PULSE</span>
              </button>
            )}
            <button
              onClick={() => setIsModalOpen(true)}
              id="open-add-guide-modal-btn"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs sm:text-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Aggiungi Guida</span>
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="pt-3 border-t border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cerca guida: biciclette, cibi, orto, energia..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              id="btn-salvavatutto-cat-autoscroll"
              onClick={() => setIsCatAutoScroll((prev) => !prev)}
              className={`px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                isCatAutoScroll
                  ? "bg-sky-950/80 border-sky-500/40 text-sky-300 hover:bg-sky-900"
                  : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
              }`}
              title={isCatAutoScroll ? "Ferma barra categorie rotante" : "Avvia barra categorie rotante"}
            >
              {isCatAutoScroll ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{isCatAutoScroll ? "Auto" : "Fermo"}</span>
            </button>

            <div
              ref={catBarRef}
              onMouseEnter={() => setIsCatHovered(true)}
              onMouseLeave={() => setIsCatHovered(false)}
              onTouchStart={() => setIsCatHovered(true)}
              onTouchEnd={() => setIsCatHovered(false)}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-1 min-w-0"
            >
              {["ALL", "Autonomia & Alimentazione", "Riparazione & Meccanica", "Salute & Sicurezza"].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-xl border text-xs transition-colors font-bold cursor-pointer shrink-0 whitespace-nowrap ${
                    selectedCategory === cat
                      ? "bg-sky-400 text-slate-950 font-black border-sky-300"
                      : "bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-900"
                  }`}
                >
                  {cat === "ALL" ? "Tutte le Guide" : cat}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Guides List */}
      <div className="space-y-4">
        {filteredGuides.map((guide) => {
          const isExpanded = expandedGuideId === guide.id;
          return (
            <div
              key={guide.id}
              className={`rounded-3xl border transition-all overflow-hidden shadow-xl backdrop-blur-sm ${
                isExpanded
                  ? "bg-slate-900 border-sky-400/50 shadow-sky-950/30"
                  : "bg-slate-900/80 border-slate-800 hover:border-slate-700"
              }`}
            >
              <div
                onClick={() => setExpandedGuideId(isExpanded ? null : guide.id)}
                className="p-6 cursor-pointer flex items-start justify-between gap-5"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-sky-300 font-bold mb-1.5">
                    {guide.category}
                    {guide.isEssential ? ' · Essenziale' : ''}
                    {` · ${guide.readTimeMin} min`}
                  </div>

                  <h3 className="text-lg font-bold text-white hover:text-sky-300 transition-colors">
                    {guide.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                    {guide.summary}
                  </p>
                </div>

                <div className="flex items-center gap-3.5 shrink-0">
                  <div className="text-right hidden sm:block">
                    <div className="text-xs font-bold text-slate-200">{guide.author}</div>
                    <div className="text-xs text-slate-500">{guide.lastUpdated}</div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300">
                    {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                  </div>
                </div>
              </div>

              {isExpanded && (
                <div className="px-6 pb-6 pt-3 border-t border-slate-800 space-y-4 text-sm animate-in fade-in duration-200">
                  <div className="space-y-2.5">
                    {guide.steps.map((step, idx) => (
                      <div key={idx} className="py-2 border-b border-slate-800/70 last:border-b-0 flex items-start gap-3">
                        <span className="font-mono font-black text-sky-300 text-xs tabular-nums shrink-0 mt-0.5">
                          0{idx + 1}.
                        </span>
                        <p className="text-slate-200 leading-relaxed text-sm">{step}</p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 flex items-center justify-between gap-3 text-xs text-slate-400">
                    <div className="flex flex-wrap gap-2">
                      {guide.tags.map((t, idx) => (
                        <span key={idx} className="px-3 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-medium">
                          #{t}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (upvotedIds.has(guide.id)) return;
                          setUpvotedIds((prev) => new Set([...prev, guide.id]));
                          if (onUpvoteGuide) onUpvoteGuide(guide.id);
                        }}
                        disabled={upvotedIds.has(guide.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          upvotedIds.has(guide.id)
                            ? "bg-sky-500/25 border-sky-400/50 text-sky-200 cursor-default"
                            : "bg-slate-950 hover:bg-sky-500/15 border-slate-700 hover:border-sky-400/40 text-sky-300"
                        }`}
                        title="Segna questa guida come utile per la comunità"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>{upvotedIds.has(guide.id) ? "Utile ✓" : "Utile"} ({guide.upvotes})</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Aggiungi Conoscenza in Salvavatutto</h3>
                  <p className="text-xs text-slate-400">Preserva un sapere pratico utile a tutta la comunità</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-xl hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGuide} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Titolo della Guida</label>
                <input
                  type="text"
                  required
                  placeholder="Es: Come riparare una gomma forata..."
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-2xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Categoria</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-2xl text-sm text-white focus:outline-none focus:border-sky-400"
                  >
                    <option value="Autonomia & Alimentazione">Autonomia & Alimentazione</option>
                    <option value="Riparazione & Meccanica">Riparazione & Meccanica</option>
                    <option value="Salute & Sicurezza">Salute & Sicurezza</option>
                    <option value="Costruzioni & Bricolage">Costruzioni & Bricolage</option>
                    <option value="Energia & Sostenibilità">Energia & Sostenibilità</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Autore</label>
                  <input
                    type="text"
                    value={newAuthor}
                    onChange={(e) => setNewAuthor(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-2xl text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Sommario</label>
                <textarea
                  required
                  rows={2}
                  placeholder="Breve spiegazione del problema e soluzione..."
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-2xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Passaggi Operativi (uno per riga)
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="1. Prima fase...\n2. Seconda fase..."
                  value={newStepsText}
                  onChange={(e) => setNewStepsText(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-2xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Tag (separati da virgola)</label>
                <input
                  type="text"
                  placeholder="Autonomia, Riparazioni, Tutorial"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-3 rounded-xl bg-slate-800 text-slate-300 text-xs sm:text-sm font-bold hover:bg-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  id="confirm-add-guide-btn"
                  className="px-6 py-3 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs sm:text-sm font-black shadow-lg"
                >
                  Salva in Salvavatutto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
