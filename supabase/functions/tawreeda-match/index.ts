import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  const apiKey = Deno.env.get("GOOGLE_GEMINI_API_KEY");
  if (!apiKey) return Response.json({ error: "Gemini is not configured. Set GOOGLE_GEMINI_API_KEY as a Supabase secret." }, { status: 503, headers: cors });
  try {
    const body = await req.json();
    const { role, profile, offers, drivers } = body ?? {};
    if (!["owner", "driver"].includes(role) || !profile || !Array.isArray(offers)) {
      return Response.json({ error: "Invalid matching request" }, { status: 400, headers: cors });
    }
    const candidates = role === "owner" ? drivers : offers;
    const prompt = `أنت مساعد المطابقة الذكي في تطبيق توريدة السوداني. مهمتك اقتراح أفضل توافق بين مالك السيارة والسائق، وليس اتخاذ قرار نيابة عنهما.
أعد JSON فقط بالشكل: {"recommendations":[{"id":"candidate id","label":"اسم السائق أو السيارة كما ورد في البيانات","score":0,"reasons":["سبب مختصر"],"caution":"تنبيه أو فارغ"}]}.
قيّم توافق المدينة، نوع السيارة والخبرة، نوع العمل، الشروط والتفضيلات. لا تخترع بيانات غير موجودة. لا تعتبر المبلغ المتفق عليه بين الطرفين من اختصاص التطبيق ولا تقترح سعراً. لا تكشف أرقام الهواتف. إذا لم توجد بيانات كافية اجعل الدرجة منخفضة واذكر ذلك.
دور المستخدم: ${role}
بيانات المستخدم: ${JSON.stringify(profile)}
العروض/المرشحون: ${JSON.stringify(candidates).slice(0, 24000)}`;
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + apiKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      return Response.json({ error: "Gemini request failed", detail: detail.slice(0, 500) }, { status: 502, headers: cors });
    }
    const result = await response.json();
    const raw = result.candidates?.[0]?.content?.parts?.[0]?.text ?? '{"recommendations":[]}';
    return Response.json(JSON.parse(raw), { headers: cors });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unexpected error" }, { status: 500, headers: cors });
  }
});
