const supabaseUrl = window.MAX_EDU_SUPABASE_URL;
const supabasePublishableKey = window.MAX_EDU_SUPABASE_PUBLISHABLE_KEY;

if (!window.supabase || typeof window.supabase.createClient !== "function") {
  window.maxEduSupabaseError = "Supabase JavaScript kutubxonasi yuklanmadi.";
} else if (!supabaseUrl || !supabasePublishableKey) {
  window.maxEduSupabaseError = "Supabase URL yoki publishable key sozlanmagan.";
} else {
  try {
    window.maxEduSupabase = window.supabase.createClient(supabaseUrl, supabasePublishableKey);
  } catch (error) {
    console.error("Supabase klientini yaratib bo‘lmadi:", error);
    window.maxEduSupabaseError = "Supabase sozlamalarini tekshiring.";
  }
}
