import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ error: "تسجيل الدخول مطلوب" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: "إعدادات المصادقة غير مكتملة" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: "جلسة الدخول غير صالحة" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. جلب الخدمات والأقسام المتاحة حالياً في قاعدة البيانات (تتحدث تلقائياً مع تعديلات الأدمن)
    const { data: services, error: servicesError } = await supabase
      .from("services")
      .select("id, name, category")
      .eq("active", true);

    if (servicesError || !services || services.length === 0) {
      return new Response(
        JSON.stringify({ error: "لا توجد خدمات متاحة حالياً في النظام" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // بناء قائمة ديناميكية بالخدمات والتصنيفات لإرسالها لنموذج الذكاء الاصطناعي
    const categoriesMap = new Map();
    services.forEach((s) => {
      if (!categoriesMap.has(s.category)) {
        categoriesMap.set(s.category, []);
      }
      categoriesMap.get(s.category).push(s.name);
    });

    let categoriesListStr = "";
    categoriesMap.forEach((names, cat) => {
      categoriesListStr += `- التصنيف: "${cat}" (الخدمات المتوفرة تحت هذا التصنيف: ${names.join(", ")})\n`;
    });

    const { description, imageBase64 } = await req.json();

    if (!description && !imageBase64) {
      return new Response(
        JSON.stringify({ error: "الوصف أو الصورة مطلوب للتشخيص" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "مفتاح Gemini API غير مكوّن" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const systemPrompt = `أنت مساعد ذكي ومحترف لتصنيف أعطال وصيانة المنازل في ليبيا.
لديك حصرياً قائمة الخدمات والتصنيفات المتاحة حالياً في النظام والتي أضافها المسؤول (الأدمن):
${categoriesListStr}

مهمتك هي تحليل وصف العطل أو الصورة بدقة متناهية، واختيار **التصنيف (category)** المناسب تماماً من القائمة أعلاه، واختيار اسم الخدمة الأدق (matched_service_name) من نفس القائمة.

أجب بصيغة JSON فقط بدون أي نص إضافي خارجه، بالشكل التالي بالضبط:
{"specialty": "اسم التصنيف الموجود في القائمة أعلاه", "matched_service_name": "اسم الخدمة الأنسب من القائمة", "confidence": رقم عشري بين 0 و 1, "summary": "وصف فني مختصر ومفيد للعطل باللغة العربية"}`;

    const parts: any[] = [{ text: systemPrompt }];
    if (description) {
      parts.push({ text: `وصف العطل من الزبون: ${description}` });
    }
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: "image/jpeg",
          data: imageBase64,
        },
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 300,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      return new Response(
        JSON.stringify({ error: "خطأ في الاتصال مع الذكاء الاصطناعي", details: errText }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      return new Response(
        JSON.stringify({ error: "استجابة غير صالحة من النموذج", raw: text }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // مطابقة الخدمة بدقة من قاعدة البيانات للحصول على الـ ID الحقيقي للخدمة
    let matchedService = services.find(
      (s) => s.name === parsed.matched_service_name || s.category === parsed.specialty
    );

    if (!matchedService) {
      matchedService = services[0];
    }

    return new Response(
      JSON.stringify({
        specialty: matchedService.category,
        serviceId: matchedService.id,
        serviceName: matchedService.name,
        confidence: parsed.confidence || 0.85,
        summary: parsed.summary || description || "تشخيص عطل منزلي",
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "خطأ داخلي في الخادم" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});