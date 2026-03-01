// --- DAWA PROXY ---
// Proxyer Danmarks Adressers Web API (DAWA) for adresse-autofuldfyldelse.
// DAWA er gratis og kræver ingen API-nøgle.
// Dokumentation: https://dawadocs.dataforsyningen.dk/

import type { Context, Config } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") || "";
  const id = url.searchParams.get("id") || "";

  try {
    // Hvis vi har et id, hent fuld adressedetalje
    if (id) {
      const response = await fetch(
        `https://api.dataforsyningen.dk/adresser/${id}?struktur=mini`,
        { headers: { "Accept": "application/json" } }
      );

      if (!response.ok) {
        return new Response(JSON.stringify({ error: "Adresse ikke fundet" }), {
          status: response.status,
          headers: { "Content-Type": "application/json" },
        });
      }

      const data = await response.json();
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Ellers: autocomplete søgning
    const dawaUrl = new URL("https://api.dataforsyningen.dk/adresser/autocomplete");
    dawaUrl.searchParams.set("q", q);
    dawaUrl.searchParams.set("per_side", "8");
    dawaUrl.searchParams.set("fuzzy", "");
    dawaUrl.searchParams.set("struktur", "mini");

    const response = await fetch(dawaUrl.toString(), {
      headers: { "Accept": "application/json" },
    });

    if (!response.ok) {
      return new Response(JSON.stringify({ error: "DAWA søgning fejlede" }), {
        status: response.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("DAWA proxy fejl:", err);
    return new Response(JSON.stringify({ error: "Intern serverfejl" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};

export const config: Config = {
  path: "/api/dawa",
};
