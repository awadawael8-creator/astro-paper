interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  AI: {
    run(
      model: string,
      input: { messages: Array<{ role: "system" | "user"; content: string }> }
    ): Promise<{ response?: string } | string>;
  };
  ADMIN_TOKEN?: string;
}

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "tech-gadget-guide-ai", model: MODEL, adminConfigured: Boolean(env.ADMIN_TOKEN) });
    }

    if (url.pathname === "/api/draft" && request.method === "POST") {
      if (!env.ADMIN_TOKEN) {
        return json({ error: "Admin token is not configured yet." }, 503);
      }

      const authorization = request.headers.get("authorization");
      if (authorization !== `Bearer ${env.ADMIN_TOKEN}`) {
        return json({ error: "Unauthorized" }, 401);
      }

      let body: { topic?: string; audience?: string };
      try {
        body = (await request.json()) as { topic?: string; audience?: string };
      } catch {
        return json({ error: "Request body must be valid JSON." }, 400);
      }

      const topic = body.topic?.trim();
      if (!topic || topic.length > 180) {
        return json({ error: "Please provide a topic (1–180 characters)." }, 400);
      }

      const audience = body.audience?.trim() || "deutschsprachige Einsteiger und Kaufinteressierte";
      const result = await env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content:
              "Du bist Redakteur eines deutschsprachigen Technik- und Gaming-Ratgebers. Erstelle einen sorgfältigen Artikelentwurf in Markdown. Erfinde keine Preise, Verfügbarkeiten, Testergebnisse, Quellen oder konkreten Produktspezifikationen. Wenn aktuelle Fakten nötig sind, markiere sie mit [REDaktionell prüfen]. Trenne belegbare Grundlagen von Einschätzungen. Keine Affiliate-Links und keine Behauptung eigener Produkttests. Schreibe klar, hilfreich und ohne Keyword-Stuffing. Gib nur den Artikelinhalt zurück, ohne Code-Fences.",
          },
          {
            role: "user",
            content: `Erstelle einen ausführlichen, gut strukturierten Artikelentwurf zum Thema: "${topic}". Zielgruppe: ${audience}. Enthalten sein sollen ein präziser Titel, kurze Einleitung, sinnvolle H2/H3-Abschnitte, praktische Checkliste und Fazit. Markiere alle prüfpflichtigen aktuellen Angaben deutlich mit [REDaktionell prüfen].`,
          },
        ],
      });

      const draft = typeof result === "string" ? result : result.response;
      if (!draft) return json({ error: "The AI model returned no text." }, 502);

      return json({
        ok: true,
        status: "draft_for_manual_review",
        topic,
        content: draft,
        note: "Dieser Entwurf wurde noch nicht veröffentlicht. Fakten und Quellen vor Freigabe prüfen.",
      });
    }

    return env.ASSETS.fetch(request);
  },
};
