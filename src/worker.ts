interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  AI: {
    run(model: string, input: { messages: Array<{ role: "system" | "user"; content: string }> }): Promise<{ response?: string } | string>;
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
      const result = await env.AI.run(MODEL, {
        messages: [
          { role: "system", content: "Du bist Redakteur eines deutschsprachigen Technik- und Gaming-Ratgebers. Erstelle einen sorgfältigen Artikelentwurf in Markdown. Erfinde keine Preise, Verfügbarkeiten, Testergebnisse, Quellen oder Produktspezifikationen. Markiere prüfpflichtige aktuelle Angaben mit [REDaktionell prüfen]. Keine Affiliate-Links und keine Behauptung eigener Produkttests. Schreibe klar und hilfreich. Gib nur den Artikelinhalt zurück." },
          { role: "user", content: "Erstelle einen ausführlichen Artikelentwurf zum Thema: \"" + topic + "\". Zielgruppe: " + audience + ". Mit präzisem Titel, Einleitung, H2/H3-Abschnitten, Checkliste und Fazit. Markiere aktuelle Angaben zur Prüfung." }
        ]
      });
      const draft = typeof result === "string" ? result : result.response;
      if (!draft) return json({ error: "The AI model returned no text." }, 502);

      const titleMatch = draft.match(/^#\s+(.+)$/m);
      const title = (titleMatch?.[1] || topic).replace(/["\r\n]/g, "").trim().slice(0, 120);
      const slug = topic.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "artikel-entwurf";
      const date = new Date().toISOString();
      const filename = slug + "-" + date.slice(0, 10) + ".md";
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
