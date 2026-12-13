export type Source = {
  title?: string;
  url?: string;
  content?: string;
  raw_content?: string;
  score?: number;
};
export type QualityReport = {
  passed: boolean;
  score: number;
  issues: string[];
  warnings: string[];
  metrics: Record<string, number>;
};

const bannedHosts =
  /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|pinterest\.[a-z.]+|facebook\.com|instagram\.com|reddit\.com)$/i;
const weakTitle =
  /top\s*\d+|besten?\s*\d+|amazon\s*best|sponsored|anzeige|werbung/i;
const multiPartSuffixes = new Set([
  "co.uk",
  "org.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "com.br",
  "com.cn",
  "co.jp",
  "com.sg",
  "co.in",
  "com.tr",
  "com.mx",
  "com.ar",
  "com.pl",
  "com.ua",
  "com.tw",
  "com.hk",
  "com.my",
  "co.za",
]);

export function sourceDomainKey(value: string): string {
  try {
    const labels = new URL(value).hostname
      .toLowerCase()
      .replace(/^www\./, "")
      .split(".");
    if (labels.length <= 2) return labels.join(".");
    const suffix = labels.slice(-2).join(".");
    return labels.slice(multiPartSuffixes.has(suffix) ? -3 : -2).join(".");
  } catch {
    return "";
  }
}

export function cleanSources(items: Source[]): Source[] {
  const seenUrls = new Set<string>();
  const valid = items
    .filter(s => {
      try {
        const u = new URL(s.url || "");
        if (
          u.protocol !== "https:" ||
          !u.hostname.includes(".") ||
          bannedHosts.test(u.hostname)
        )
          return false;
        const canonical = u.origin + u.pathname.replace(/\/$/, "");
        if (
          seenUrls.has(canonical) ||
          (s.content || s.raw_content || "").trim().length < 180
        )
          return false;
        seenUrls.add(canonical);
        return true;
      } catch {
        return false;
      }
    })
    .sort(
      (a, b) =>
        Number(weakTitle.test(a.title || "")) -
          Number(weakTitle.test(b.title || "")) ||
        Number(b.score || 0) - Number(a.score || 0)
    );

  const selected: Source[] = [];
  const selectedUrls = new Set<string>();
  const domains = new Set<string>();
  for (const source of valid) {
    const domain = sourceDomainKey(source.url || "");
    if (domain && !domains.has(domain)) {
      selected.push(source);
      domains.add(domain);
      selectedUrls.add(source.url || "");
    }
  }
  for (const source of valid) {
    if (selected.length >= 10) break;
    if (!selectedUrls.has(source.url || "")) {
      selected.push(source);
      selectedUrls.add(source.url || "");
    }
  }
  return selected.slice(0, 10);
}

export function qualityCheck(
  markdown: string,
  sources: Source[]
): QualityReport {
  const hard: string[] = [];
  const warnings: string[] = [];
  const text = markdown.trim();
  const sourceHeading = /^##\s+Quellen\s*$/im.exec(text);
  const bodyText = sourceHeading ? text.slice(0, sourceHeading.index) : text;
  const sourcesSection = sourceHeading
    ? text
        .slice(sourceHeading.index + sourceHeading[0].length)
        .split(/^##\s+/m)[0]
    : "";
  const words = bodyText.split(/\s+/).filter(Boolean).length;
  const headings = [...bodyText.matchAll(/^#{1,3}\s+(.+)$/gm)].map(m => m[1]);
  const refs = [...bodyText.matchAll(/\[(\d+)\](?!\()/g)].map(m =>
    Number(m[1])
  );
  const uniqueRefs = new Set(refs);
  const domains = new Set(
    sources.map(s => sourceDomainKey(s.url || "")).filter(Boolean)
  );
  const sourcesWithLinks = sources.filter(
    s => Boolean(s.url) && sourcesSection.includes(s.url!)
  );
  const citedDomains = new Set(
    sourcesWithLinks.map(s => sourceDomainKey(s.url || "")).filter(Boolean)
  );
  const citeOutOfRange = refs.some(n => n < 1 || n > sources.length);
  const missingCited = [...uniqueRefs].filter(
    n =>
      !sources[n - 1] ||
      !sourcesSection.includes(sources[n - 1].url || "__MISSING_URL__")
  );
  const paragraphs = bodyText
    .split(/\n\s*\n/)
    .filter(p => !p.startsWith("#") && p.length > 180);
  const currentClaim =
    /\b(?:\d{2,4}\s?(?:€|Euro|Hz|ms|Zoll|inch)|HDMI\s*2\.1|OLED|IPS|HDR\d+|4K|QHD|WQHD|VRR)\b/i;
  const uncitedClaims = paragraphs.filter(
    p =>
      currentClaim.test(p) &&
      !/\[\d+\]/.test(p) &&
      !/\b(?:Checkliste|Prüfbedarf|Quellen)\b/i.test(p)
  ).length;

  if (sources.length < 4 || domains.size < 3)
    hard.push(
      "Quellenbasis unzureichend: mindestens 4 URLs aus 3 unabhängigen Domains."
    );
  if (words < 500) hard.push("Haupttext ist zu kurz (unter 500 Wörtern).");
  if (words > 2200)
    hard.push("Haupttext ist ungewöhnlich lang (über 2.200 Wörter).");
  if (!sourceHeading || sourcesWithLinks.length < 4 || citedDomains.size < 3)
    hard.push(
      "Quellenliste enthält nicht alle vier Recherche-URLs aus mindestens 3 Domains."
    );
  if (citeOutOfRange || missingCited.length)
    hard.push(
      "Mindestens eine Quellenmarke verweist auf keine passende Recherche-URL."
    );
  if (
    /\b(?:selbst getestet|wir haben getestet|unser Praxistest|garantiert bester|perfekter Monitor)\b/i.test(
      bodyText
    )
  )
    hard.push("Unbelegte Test- oder Werbeversprechen.");
  if (/\[(?:Quelle|Link einfügen|URL)\]/i.test(bodyText))
    hard.push("Unfertige Platzhalter im Text.");

  // Editorial polish is not a publication blocker when core evidence is sound.
  if (words < 700)
    warnings.push("Artikel liegt unter dem Richtwert von 700 Wörtern.");
  if (
    !/^#\s+\S.+/m.test(bodyText) ||
    (bodyText.match(/^##\s+/gm) || []).length < 4
  )
    warnings.push("Artikelstruktur könnte ausführlicher sein.");
  for (const section of [
    "Fazit",
    "Kauf-Checkliste",
    "Redaktioneller Prüfbedarf",
  ]) {
    if (!headings.some(h => h.trim().toLowerCase() === section.toLowerCase()))
      warnings.push("Abschnitt fehlt: " + section);
  }
  if (!/\|[^\n]+\|\s*\n\|\s*:?-{3,}/.test(bodyText))
    warnings.push("Keine Vergleichstabelle vorhanden.");
  if (uniqueRefs.size < 3 || refs.length < 4)
    warnings.push("Wenige Quellenbelege im Fließtext.");
  if (uncitedClaims > 1)
    warnings.push(
      "Mehrere technische Aussagen sollten präzisere Quellenverweise erhalten."
    );
  const productComparison =
    /^##\s+(?:Produktvergleich|Modellvergleich)\s*$/im.exec(bodyText);
  if (productComparison) {
    const afterHeading = bodyText.slice(
      productComparison.index + productComparison[0].length
    );
    const nextHeading = /^##\s+/m.exec(afterHeading);
    const section = nextHeading
      ? afterHeading.slice(0, nextHeading.index)
      : afterHeading;
    const rows = section
      .split("\n")
      .filter(line => /^\|/.test(line) && !/^\|\s*:?-+/.test(line))
      .slice(1);
    if (rows.some(line => !/\[\d+\]/.test(line)))
      warnings.push("Einige Tabellenzeilen benötigen noch Quellenverweise.");
  }

  return {
    passed: hard.length === 0,
    score: Math.max(0, 100 - hard.length * 30 - warnings.length * 4),
    issues: hard,
    warnings,
    metrics: {
      words,
      sources: sources.length,
      sourceDomains: domains.size,
      citations: refs.length,
      distinctCitations: uniqueRefs.size,
      sourceLinks: sourcesWithLinks.length,
      uncitedTechnicalParagraphs: uncitedClaims,
    },
  };
}
