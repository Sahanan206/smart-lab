/**
 * SmartLab Pro runtime configuration.
 *
 * Leave these blank for immediate zero-config mode on GitHub Pages
 * (uses the validated local JS engine + browser localStorage history).
 *
 * To connect your hosted FastAPI backend or Supabase project globally,
 * set the defaults below — or configure them anytime inside the app's
 * Settings modal (persisted in localStorage).
 */
window.SMARTLAB_CONFIG = {
  // Live FastAPI backend hosted on Render
  API_BASE_URL: "https://smart-lab-v9i9.onrender.com",
  // Example: "https://your-project.supabase.co"
  SUPABASE_URL: "",
  // Publishable / anon key only — never use the service_role key here.
  SUPABASE_ANON_KEY: "",
};
