// --- BBR PROXY ---
// Henter boligdata fra Bygnings- og Boligregistret (BBR) via OIS/Dataforsyningen.
//
// OPSÆTNING: Kræver en gratis token fra https://dataforsyningen.dk
// Tilføj følgende environment variable i Netlify:
//   DATAFORSYNINGEN_TOKEN = din_token_her
//
// Dokumentation: https://api.dataforsyningen.dk/

import type { Context, Config } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const adresseId = url.searchParams.get("adresseId") || "";

  if (!adresseId) {
    return new Response(JSON.stringify({ error: "Mangler adresseId parameter" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Tjek om token er konfigureret
  const token = Netlify.env.get("DATAFORSYNINGEN_TOKEN");

  if (!token) {
    // Returner en "ikke konfigureret" respons — frontend håndterer fallback til manuel indtastning
    return new Response(
      JSON.stringify({
        status: "not_configured",
        message: "BBR API er ikke konfigureret. Udfyld venligst boligdata manuelt.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  try {
    // Hent BBR enhedsdata via adresse-ID
    // BBR light endpoint returnerer boligoplysninger baseret på DAWA adresse-ID
    const bbrUrl = new URL("https://api.dataforsyningen.dk/bbrlight/enheder");
    bbrUrl.searchParams.set("adresseid", adresseId);
    bbrUrl.searchParams.set("token", token);

    const response = await fetch(bbrUrl.toString(), {
      headers: { "Accept": "application/json" },
    });

    if (!response.ok) {
      return new Response(
        JSON.stringify({
          status: "error",
          message: "BBR opslag fejlede. Udfyld venligst data manuelt.",
        }),
        {
          status: 200, // Returner 200 så frontend håndterer det som fallback
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const bbrData = await response.json();

    if (!bbrData || bbrData.length === 0) {
      return new Response(
        JSON.stringify({
          status: "not_found",
          message: "Ingen BBR data fundet for denne adresse.",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // Udtræk de relevante felter fra BBR data
    const enhed = bbrData[0];

    // Kortlæg BBR boligtype koder til læsbare typer
    const boligtypeMap: Record<string, string> = {
      "1": "Villa",
      "2": "Rækkehus",
      "3": "Ejerlejlighed",
      "4": "Ejerlejlighed",
      "5": "Andelsbolig",
      "6": "Landejendom",
      "110": "Villa",
      "120": "Villa",
      "130": "Rækkehus",
      "140": "Rækkehus",
      "150": "Ejerlejlighed",
      "160": "Andelsbolig",
    };

    const result = {
      status: "ok",
      data: {
        boligarealM2: enhed.enh020EnhedensAreal || null,
        byggeaar: enhed.enh023OpfoertAar || null,
        antalVaerelser: enhed.enh025AntalVaerelser || null,
        boligtype: boligtypeMap[String(enhed.enh021AnvendelseskodeEnhed)] || null,
        etage: enhed.enh024Etage || null,
      },
    };

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("BBR proxy fejl:", err);
    return new Response(
      JSON.stringify({
        status: "error",
        message: "Serverfejl ved BBR opslag. Udfyld venligst data manuelt.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
};

export const config: Config = {
  path: "/api/bbr",
};
