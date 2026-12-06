interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  AI: {
    run(model: string, input: { messages: Array<{ role: "system" | "user"; content: string }>; max_tokens?: number; temperature?: number }): Promise<{ response?: string } | string>;
  };
  ADMIN_TOKEN?: string;
  GITHUB_TOKEN?: string;
}

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "tech-gadget-guide-ai", model: MODEL, adminConfigured: Boolean(env.ADMIN_TOKEN), githubConfigured: Boolean(env.GITHUB_TOKEN) });
    }
    if (url.pathname === "/api/draft" && request.method === "POST") {
      if (!env.ADMIN_TOKEN) return json({ error: "Admin token is not configured." }, 503);
      if (!env.GITHUB_TOKEN) return json({ error: "GitHub token is not configured." }, 503);
      if (request.headers.get("authorization") !== "Bearer " + env.ADMIN_TOKEN) return json({ error: "Unauthorized" }, 401);

      let body: { topic?: string; audience?: string };
      try { body = await request.json() as { topic?: string; audience?: string }; }
      catch { return json({ error: "Request body must be valid JSON." }, 400); }

      const topic = body.topic?.trim();
      if (!topic || topic.length > 180) return json({ error: "Please provide a topic (1–180 characters)." }, 400);
      const audience = body.audience?.trim() || "deutschsprachige Einsteiger und Kaufinteressierte";
      let result: { response?: string } | string;
      try {
        result = await env.AI.run(MODEL, {
          max_tokens: 3000,
          temperature: 0.35,
          messages: [
            { role: "system", content: "Du bist Chefredakteur eines seriösen deutschsprachigen Technik- und Gaming-Ratgebers. Schreibe einen vollständigen, substanziellen Artikelentwurf in gutem Deutsch und Markdown. Umfang: ungefähr 900 bis 1.200 Wörter. WICHTIG: Beende den Artikel vollständig; niemals mitten im Satz oder Abschnitt abbrechen. Erfinde niemals konkrete Produktmodelle, Preise, Rabatte, Verfügbarkeiten, Testergebnisse, Messwerte, Quellen, URLs oder technische Spezifikationen. Wenn das Thema konkrete Kaufempfehlungen verlangt, erkläre stattdessen nachvollziehbare Produktkategorien und Auswahlkriterien und setze an Stellen, an denen aktuelle Modellvergleiche nötig sind, den Hinweis [REDaktionell recherchieren: konkrete Modelle und aktuelle Preise ergänzen]. Keine Affiliate-Links und keine Behauptung eigener Produkttests. Keine unbelegten Superlative. Verwende eine klare Struktur mit genau diesen Bestandteilen: aussagekräftige H1; kurze Einleitung; Inhaltsübersicht; mindestens fünf sinnvolle H2-Abschnitte; konkrete Kriterien und typische Fehler; eine übersichtliche Vergleichstabelle mit Kategorien, Vorteilen, Nachteilen und geeignetem Nutzertyp (ohne erfundene Modelle oder Preise); praktische Kauf-Checkliste; Fazit; abschließender Abschnitt \"Was vor Veröffentlichung noch geprüft werden muss\" mit konkreten Prüfpunkten. Schreibe nutzerorientiert, vermeide Wiederholungen und leere Werbesprache. Gib ausschließlich den Artikelinhalt zurück." },
            { role: "user", content: "Erstelle einen vollständigen redaktionellen Artikelentwurf zum Thema: \"" + topic + "\". Zielgruppe: " + audience + ". Der Text muss in sich abgeschlossen sein, mindestens 700 Wörter umfassen und mit einem vollständigen Fazit enden. Falls aktuelle Produktinformationen erforderlich wären, kennzeichne sie zur Recherche statt sie zu erfinden." }
          ]
        });
      } catch (error) {
        return json({ error: "Die KI-Erstellung ist fehlgeschlagen.", details: String(error).slice(0, 300) }, 502);
      }
      const draft = typeof result === "string" ? result : result.response;
      if (!draft || draft.trim().length < 3000 || !/^##?\s+.+/m.test(draft) || !/Fazit/i.test(draft)) {
        return json({ error: "Der KI-Entwurf war unvollständig und wurde deshalb nicht in GitHub gespeichert. Bitte erneut versuchen.", details: "Die Mindestlänge oder die erforderliche Artikelstruktur wurde nicht erreicht." }, 502);
      }

      const titleMatch = draft.match(/^#\s+(.+)$/m);
      const title = (titleMatch?.[1] || topic).replace(/["\r\n]/g, "").trim().slice(0, 120);
      const slug = topic.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "artikel-entwurf";
      const date = new Date().toISOString();
      const timeKey = date.slice(0, 19).replace(/[-:T]/g, "") + "-" + crypto.randomUUID().slice(0, 8);
      const filename = slug + "-" + timeKey + ".md";
      const escapeYaml = (value: string) => value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, " ");
      const frontmatter = [
        "---",
        'author: "Tech & Gadget Guide Redaktion"',
        "pubDatetime: " + date,
        'title: "' + escapeYaml(title) + '"',
        "featured: false",
        "draft: true",
        "tags:",
        "  - Gaming",
        "  - Technik",
        "  - Kaufberatung",
        'description: "' + escapeYaml(topic.slice(0, 150)) + '"',
        "---",
        "",
        draft.trim(),
        "",
        "*KI-generierter Entwurf. Vor Veröffentlichung Fakten, Quellen und Aktualität redaktionell prüfen.*"
      ].join("\n");

      const githubResponse = await fetch("https://api.github.com/repos/awadawael8-creator/astro-paper/contents/src/content/posts/" + filename, {
        method: "PUT",
        headers: {
          Authorization: "Bearer " + env.GITHUB_TOKEN,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
          Accept: "application/vnd.github+json",
          "User-Agent": "Tech-Gadget-Guide-Worker"
        },
        body: JSON.stringify({
          message: "Add AI draft: " + title,
          content: btoa(unescape(encodeURIComponent(frontmatter))),
          branch: "main"
        })
      });
      if (!githubResponse.ok) {
        const errorText = await githubResponse.text();
        return json({ error: "GitHub could not save the draft.", details: errorText.slice(0, 500) }, 502);
      }
      const saved = await githubResponse.json() as { content?: { path?: string; html_url?: string } };
      return json({
        ok: true,
        status: "saved_as_unpublished_draft",
        title,
        path: saved.content?.path,
        url: saved.content?.html_url,
        note: "Der Entwurf wurde in GitHub gespeichert und bleibt draft: true. Vor Veröffentlichung Fakten und Quellen prüfen."
      });
    }
    return env.ASSETS.fetch(request);
  }
};
