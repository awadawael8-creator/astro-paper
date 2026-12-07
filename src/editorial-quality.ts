export type Source = { title?: string; url?: string; content?: string; raw_content?: string; score?: number };
export type QualityReport = { passed: boolean; score: number; issues: string[]; metrics: Record<string, number> };

const bannedHosts = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|pinterest\.[a-z.]+|facebook\.com|instagram\.com|reddit\.com)$/i;
const weakTitle = /top\s*\d+|besten?\s*\d+|amazon\s*best|sponsored|anzeige|werbung/i;
export function cleanSources(items: Source[]): Source[] {
  const seen = new Set<string>();
  return items.filter(s => {
    try {
      const u = new URL(s.url || "");
      if (u.protocol !== "https:" || !u.hostname.includes(".") || bannedHosts.test(u.hostname)) return false;
      const canonical = u.origin + u.pathname.replace(/\/$/, "");
      if (seen.has(canonical) || (s.content || s.raw_content || "").trim().length < 180) return false;
      seen.add(canonical);
      return true;
    } catch { return false; }
  }).sort((a,b) => Number(weakTitle.test(a.title || "")) - Number(weakTitle.test(b.title || ""))).slice(0, 10);
}
export function qualityCheck(markdown: string, sources: Source[]): QualityReport {
  const issues: string[] = [];
  const text = markdown.trim();
  const words = text.split(/\s+/).length;
  const headings = [...text.matchAll(/^#{1,3}\s+(.+)$/gm)].map(m=>m[1]);
  const refs = [...text.matchAll(/\[(\d+)\](?!\()/g)].map(m=>Number(m[1]));
  const uniqueRefs = new Set(refs);
  const sourcesSection = text.match(/^##\s+Quellen\s*$([\s\S]*?)(?=^##\s+|$)/mi)?.[1] || "";
  const domains = new Set(sources.map(s => { try {return new URL(s.url).hostname.replace(/^www\./,"");} catch {return "";}}));
  const citedDomains = new Set<string>();
  const sourcesWithLinks = sources.filter(s => s.url && sourcesSection.includes(s.url));
  const sourceYears = sources.map(s => Number((s.title || "").match(/20\\d{2}/)?.[0] || 0)).filter(Boolean);
  const currentYear = new Date().getUTCFullYear();
  const staleSources = sourceYears.filter(y => y < currentYear - 2).length;
  const futureSources = sourceYears.filter(y => y > currentYear).length;
  const productRows = bodyText.split("\\n").filter(line => /^\\|/.test(line) && /[A-Z0-9][A-Za-z0-9 .-]{2,}/.test(line) && !/^\\|\\s*:?-+/.test(line));
  const uncitedProductRows = productRows.filter(line => !/\\[\\d+\\]/.test(line) && !/Monitor\\s*\\|/i.test(line)).length;
  sourcesWithLinks.forEach(s=> {try {citedDomains.add(new URL(s.url).hostname.replace(/^www\./,""));} catch {}});
  const citeOutOfRange = refs.some(n=>n<1 || n>sources.length);
  const missingCited = [...uniqueRefs].filter(n=>!sources[n-1] || !sourcesSection.includes(sources[n-1].url || "__MISSING_URL__"));
  const paragraphs = text.split(/\n\s*\n/).filter(p=>!p.startsWith("#") && p.length>180);
  const currentClaim = /\b(?:\d{2,4}\s?(?:€|Euro|Hz|ms|Zoll|inch)|HDMI\s*2\.1|OLED|IPS|HDR\d+|4K|QHD|WQHD|VRR)\b/i;
  const uncitedClaims = paragraphs.filter(p=>currentClaim.test(p) && !/\[\d+\]/.test(p) && !/\b(?:Checkliste|Prüfbedarf|Quellen)\b/i.test(p)).length;
  if (sources.length < 4 || domains.size < 3) issues.push("Zu wenig unterschiedliche Recherchequellen (mindestens 4 URLs aus 3 Domains).");
  if (words < 750) issues.push("Artikel zu kurz: mindestens 750 Wörter.");
  if (words > 1900) issues.push("Artikel zu lang: maximal 1900 Wörter.");
  if (!/^#\s+\S.+/m.test(text) || (text.match(/^##\s+/gm)||[]).length < 5) issues.push("Unzureichende Artikelstruktur.");
  for (const section of ["Fazit","Quellen","Kauf-Checkliste","Redaktioneller Prüfbedarf"]) if (!headings.some(h=>h.toLowerCase().includes(section.toLowerCase()))) issues.push("Abschnitt fehlt: "+section);
  if (!/\|[^\n]+\|\s*\n\|\s*:?-{3,}/.test(text)) issues.push("Vergleichstabelle fehlt.");
  if (uniqueRefs.size < 4 || refs.length < 6) issues.push("Zu wenige Quellenbelege im Fließtext.");
  if (citeOutOfRange || missingCited.length) issues.push("Quellenmarken ohne passenden URL-Eintrag.");
  if (sourcesWithLinks.length < 4 || citedDomains.size < 3) issues.push("Quellenliste ohne mindestens 4 echte Recherche-URLs aus 3 Domains.");
  if (staleSources > 0) issues.push("Mindestens eine Quelle wirkt anhand ihres Titels älter als zwei Jahre; Aktualität prüfen oder ersetzen.");
  if (futureSources > 0) issues.push("Quelle mit zukünftigem Jahresbezug gefunden; nicht als bereits verfügbare Information verwenden.");
  if (uncitedProductRows > 0) issues.push("Produktvergleich enthält Tabellenzeilen ohne Quellenbeleg.");
  if (!sourceHeading) issues.push("Eigenständiger Quellenabschnitt fehlt.");
  if (uncitedClaims > 1) issues.push("Mehrere technische Aussagen ohne Quellenverweis.");
  if (/\b(?:selbst getestet|wir haben getestet|unser Praxistest|garantiert bester|perfekter Monitor)\b/i.test(text)) issues.push("Unbelegte Test- oder Werbeversprechen.");
  if (/\[(?:Quelle|Link einfügen|URL|Redaktionell verifizieren)\]/i.test(text)) issues.push("Unfertige Platzhalter im Text.");
  if (!/\b(?:Vorteile|Nachteile|Einschränkungen|Grenzen)\b/i.test(text)) issues.push("Abwägung von Vor- und Nachteilen fehlt.");
  if (!/\b(?:PS5|PlayStation|Konsole|Gaming)\b/i.test(text)) issues.push("Zielkontext nicht erkennbar.");
  return { passed: issues.length===0, score: Math.max(0,100-issues.length*12), issues, metrics:{words, sources:sources.length, sourceDomains:domains.size, citations:refs.length, distinctCitations:uniqueRefs.size, uncitedTechnicalParagraphs:uncitedClaims, sourceLinks:sourcesWithLinks.length, uncitedProductRows, staleSources, futureSources} };
}
