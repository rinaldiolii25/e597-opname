// FILE: api/rekomendasi-spec.js
// Endpoint Vercel Serverless untuk mencari 4 Nilai Jual Utama (Spec Card 9x7 cm)
// Menggunakan Gemini API + Google Search Grounding via process.env.GEMINI_API_KEY

module.exports = async function handler(req, res) {
  // Header CORS agar bisa dipanggil dari frontend Vercel maupun pengujian lokal
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({
      status: "error",
      pesan: "Metode tidak didukung. Gunakan GET atau POST."
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      status: "error",
      pesan: "GEMINI_API_KEY belum terbaca di Environment Variables Vercel. Pastikan sudah disimpan lalu Redeploy."
    });
  }

  // Ambil parameter dari query (GET) atau body (POST)
  let body = {};
  if (req.method === "POST") {
    if (typeof req.body === "string") {
      try {
        body = JSON.parse(req.body);
      } catch (_) {
        body = {};
      }
    } else if (req.body && typeof req.body === "object") {
      body = req.body;
    }
  }

  const model = String((req.query && req.query.model) || body.model || "").trim();
  const brand = String((req.query && req.query.brand) || body.brand || "").trim();

  if (!model) {
    return res.status(400).json({
      status: "error",
      pesan: "Parameter 'model' wajib diisi. Contoh: /api/rekomendasi-spec?model=iPhone+16+Pro+Max&brand=Apple"
    });
  }

  const prompt = [
    `Cari spesifikasi resmi terbaru untuk perangkat: ${brand ? brand + " " : ""}${model}.`,
    "Berikan tepat 4 Nilai Jual Utama (Key Selling Points) dalam Bahasa Indonesia yang ringkas untuk dicetak pada kartu display toko ukuran 9x7 cm.",
    "Aturan ketat:",
    "1. Setiap poin memiliki 'title' (maksimal 22 karakter) dan 'subtitle' (maksimal 28 karakter).",
    "2. Fokus pada 4 aspek terkuat: Chipset/Performa, Layar/Ketahanan, Kamera, dan Baterai/Pengisian/Kapasitas.",
    "3. Balas HANYA dengan JSON valid tanpa teks tambahan, dengan format:",
    '{"specs":[{"title":"...","subtitle":"..."},{"title":"...","subtitle":"..."},{"title":"...","subtitle":"..."},{"title":"...","subtitle":"..."}]}'
  ].join("\n");

  const endpoint =
    const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" +
    encodeURIComponent(apiKey);

  try {
    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.2
        }
      })
    });

    const rawData = await geminiRes.json();

    if (!geminiRes.ok) {
      const msg =
        (rawData && rawData.error && rawData.error.message) ||
        `Gagal menghubungi Gemini API (HTTP ${geminiRes.status})`;
      return res.status(geminiRes.status).json({
        status: "error",
        pesan: msg
      });
    }

    const candidate = rawData && rawData.candidates && rawData.candidates[0];
    const parts = (candidate && candidate.content && candidate.content.parts) || [];
    const textOutput = parts.map((p) => p.text || "").join("\n").trim();

    // Bersihkan blok markdown ```json ... ``` jika ada, lalu parse JSON
    const cleaned = textOutput
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    let parsed = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch (_) {
      const matchJson = cleaned.match(/\{[\s\S]*\}/);
      if (matchJson) {
        parsed = JSON.parse(matchJson[0]);
      }
    }

    const specs =
      parsed && Array.isArray(parsed.specs)
        ? parsed.specs.slice(0, 4).map((s) => ({
            title: String((s && s.title) || "").trim(),
            subtitle: String((s && s.subtitle) || "").trim()
          }))
        : [];

    // Ekstrak tautan sumber kredibel dari Google Search Grounding
    const chunks =
      (candidate &&
        candidate.groundingMetadata &&
        candidate.groundingMetadata.groundingChunks) ||
      [];
    const seenUrls = new Set();
    const sources = [];

    for (const chunk of chunks) {
      const web = chunk && chunk.web;
      if (web && web.uri && !seenUrls.has(web.uri)) {
        seenUrls.add(web.uri);
        sources.push({
          title: String(web.title || web.uri).trim(),
          url: String(web.uri).trim()
        });
      }
    }

    return res.status(200).json({
      status: "sukses",
      brand: brand || "",
      model,
      specs,
      sources,
      checkedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({
      status: "error",
      pesan: err.message || "Terjadi kendala saat mengambil rekomendasi spesifikasi."
    });
  }
};
