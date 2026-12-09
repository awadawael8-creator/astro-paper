export type Source = { title?: string; url?: string; content?: string; raw_content?: string; score?: number };
export type QualityReport = { passed: boolean; score: number; issues: string[]; metrics: Record<string, number> };

const bannedHosts = /(^|\\.)(youtube\\.com|youtu\\.be|tiktok\\.com|pinterest\\.[a-z.]+|facebook\\.com|instagram\\.com|reddit\\.com)$/i;
const weakTitle = /top\\s*\\d+|besten?\\s*\\d+|amazon\\s*best|sponsored|anzeige|werbung/i;

export function cleanSources(items: Source[]): Source[] {
  const seen = new Set<string>();
  return items.filter(s => {
    try {
      const u = new URL(s.url || "");
      if (u.protocol !== "https:" || !u.hostname.includes(".") || bannedHosts.test(u.hostname)) return false;
      const canonical = u.origin + u.pathname.replace(/\\/$/, "");
      if (seen.has(canonical) || (s.content || s.raw_content || "").trim().length < 180) return false;
      seen.add(canonical);
      return true;
    } catch { return false; }
  }).sort((a,b) => Number(weakTitle.test(a.title || "")) - Number(weakTitle.test(b.title || ""))).slice(0, 10);
}

function normalizedDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function sourceEvidence(source: Source): string {
  return [source.title, source.url, source.content, source.raw_content].filter(Boolean).join(" ").toLowerCase();
}

function checkProductRowEvidence(line: string, sources: Source[]): boolean {
  const cells = line.split("|").slice(1, -1).map(cell => cell.replace(/\\[\\d+\\]/g, "").trim());
  if (cells.length < 2) return false;
  const refs = [...line.matchAll(/\\[(\\d+)\\]/g)].map(match => Number(match[1])).filter(n => n >= 1 && n <= sources.length);
  if (!refs.length) return false;
  const model = cells[0].toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const modelTokens = model.split(/\\s+/).filter(token => token.length > 1 && !["logitech", "razer"].includes(token));
  const row = cells.join(" ").toLowerCase();
  const numericFacts = [...row.matchAll(/\\d+(?:[.,]\\d+)?\\s*(?:dpi|g|gramm|kg|€|euro|stunden|h|ms|hz|ips)\\b/gi)].map(match => normalizedDigits(match[0]));
  const wirelessClaim = /\\bkabellos\\b|\\bwireless\\b/i.test(row);
  const wiredClaim = /\\bkabelgebunden\\b|\\bwired\\b/i.test(row);
  return refs.some(ref => {
    const evidence = sourceEvidence(sources[ref - 1]);
    const identitySupported = modelTokens.length > 0 && modelTokens.every(token => evidence.includes(token));
    const numbersSupported = numericFacts.every(number => number && evidence.replace(/[^0-9]/g, "").includes(number));
    const wirelessSupported = !wirelessClaim || /wireless|kabellos|lightspeed|bluetooth/i.test(evidence);
    const wiredSupported = !wiredClaim || /\\bwired\\b|kabelgebunden|speedflex|kabelgebundene/i.test(evidence);
    return identitySupported && numbersSupported && wirelessSupported && wiredSupported;
  });
}

export function qualityCheck(markdown: string, sources: Source[]): QualityReport {
  const issues: string[] = [];
  const text = markdown.trim();
  const sourceHeading = /^##\\s+Quellen\\s*$/im.exec(text);
  const bodyText = sourceHeading ? text.slice(0, sourceHeading.index) : text;
  const sourcesSection = sourceHeading ? text.slice(sourceHeading.index + sourceHeading[0].length).split(/^##\\s+/m)[0] : "";
  const words = bodyText.split(/\\s+/).length;
  const headings = [...bodyText.matchAll(/^#{1,3}\\s+(.+)$/gm)].map(m=>m[1]);
  const refs = [...bodyText.matchAll(/\\[(\\d+)\\](?!\\()/g)].map(m=>Number(m[1]));
  const uniqueRefs = new Set(refs);
  const domains = new Set(sources.map(s => { try {return new URL(s.url || "").hostname.replace(/^www\\./,"");} catch {return "";}}).filter(Boolean));
  const sourcesWithLinks = sources.filter(s => Boolean(s.url) && sourcesSection.includes(s.url!));
  const citedDomains = new Set<string>();
  sourcesWithLinks.forEach(s=> {try {citedDomains.add(new URL(s.url!).hostname.replace(/^www\\./,""));} catch {}});
  const citeOutOfRange = refs.some(n=>n<1 || n>sources.length);
  const missingCited = [...uniqueRefs].filter(n=>!sources[n-1] || !sourcesSection.includes(sources[n-1].url || "__MISSING_URL__"));
  const paragraphs = bodyText.split(/\\n\\s*\\n/).filter(p=>!p.startsWith("#") && p.length>180);
  const currentClaim = /\\b(?:\\d{2,4}\\s?(?:€|Euro|Hz|ms|Zoll|inch)|HDMI\\s*2\\.1|OLED|IPS|HDR\\d+|4K|QHD|WQHD|VRR)\\b/i;
  const uncitedClaims = paragraphs.filter(p=>currentClaim.test(p) && !/\\[\\d+\\]/.test(p) && !/\\b(?:Checkliste|Prüfbedarf|Quellen)\\b/i.test(p)).length;
  const productComparison = /^##\\s+(?:Produktvergleich|Modellvergleich)\\s*$/im.exec(bodyText);
  let productRows: string[] = [];
  if (productComparison) {
    const afterHeading = bodyText.slice(productComparison.index + productComparison[0].length);
    const nextHeading = /^##\\s+/m.exec(afterHeading);
    const section = nextHeading ? afterHeading.slice(0, nextHeading.index) : afterHeading;
    const tableLines = section.split("\\n").filter(line => /^\\|/.test(line));
    const dataRows = tableLines.filter(line => !/^\\|\\s*:?-+/.test(line)).slice(1);
    productRows = dataRows;
  }
  const uncitedProductRows = productRows.filter(line => !/\\[\\d+\\]/.test(line)).length;
  const unsupportedProductRows = productRows.filter(line => /\\[\\d+\\]/.test(line) && !checkProductRowEvidence(line, sources)).length;

  if (sources.length < 4 || domains.size < 3) issues.push("Zu wenig unterschiedliche Recherchequellen (mindestens 4 URLs aus 3 Domains).");
  if (words < 750) issues.push("Artikel zu kurz: mindestens 750 Wörter.");
  if (words > 1900) issues.push("Artikel zu lang: maximal 1900 Wörter.");
  if (!/^#\\s+\\S.+/m.test(bodyText) || (bodyText.match(/^##\\s+/gm)||[]).length < 5) issues.push("Unzureichende Artikelstruktur.");
  for (const section of ["Fazit","Kauf-Checkliste","Redaktioneller Prüfbedarf","Vorteile","Nachteile und Einschränkungen"]) {
    if (!headings.some(h => h.trim().toLowerCase() === section.toLowerCase())) {
      issues.push("Abschnitt fehlt: " + section);
    }
  }
  if (!sourceHeading) issues.push("Eigenständiger Quellenabschnitt fehlt.");
  if (!/\\|[^\\n]+\\|\\s*\\n\\|\\s*:?-{3,}/.test(bodyText)) issues.push("Vergleichstabelle fehlt.");
  if (uniqueRefs.size < 4 || refs.length < 6) issues.push("Zu wenige Quellenbelege im Fließtext.");
  if (citeOutOfRange || missingCited.length) issues.push("Quellenmarken ohne passenden URL-Eintrag.");
  if (sourcesWithLinks.length < 4 || citedDomains.size < 3) issues.push("Quellenliste ohne mindestens 4 echte Recherche-URLs aus 3 Domains.");
  if (uncitedProductRows > 0) issues.push("Produktvergleich enthält Tabellenzeilen ohne Quellenbeleg.");
  if (unsupportedProductRows > 0) issues.push("Produktvergleich enthält Produktdaten, die von den jeweils zitierten Quellen nicht ausreichend gestützt werden.");
  if (uncitedClaims > 1) issues.push("Mehrere technische Aussagen ohne Quellenverweis.");
  if (/\\b(?:selbst getestet|wir haben getestet|unser Praxistest|garantiert bester|perfekter Monitor)\\b/i.test(bodyText)) issues.push("Unbelegte Test- oder Werbeversprechen.");
  if (/\\[(?:Quelle|Link einfügen|URL)\\]/i.test(bodyText)) issues.push("Unfertige Platzhalter im Text.");

  return { passed: issues.length===0, score: Math.max(0,100-issues.length*12), issues, metrics:{words, sources:sources.length, sourceDomains:domains.size, citations:refs.length, distinctCitations:uniqueRefs.size, sourceLinks:sourcesWithLinks.length, uncitedTechnicalParagraphs:uncitedClaims, uncitedProductRows, unsupportedProductRows} };
}
