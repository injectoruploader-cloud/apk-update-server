/**
 * assets/js/supabase-client.js
 *
 * Fill these in from Supabase Dashboard -> Project Settings -> API.
 * SUPABASE_ANON_KEY is safe to expose publicly — it only grants what your
 * RLS policies allow (see supabase/schema.sql).
 */
const SUPABASE_URL = "https://ruwifqwqibpvlgdhtgrl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ1d2lmcXdxaWJwdmxnZGh0Z3JsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU2NDYyNDEsImV4cCI6MjEwMTIyMjI0MX0.zUQBLjuASrZO84jRyyGL4hmIK9MyeQmUoCyiZkJJFfg";

// supabase-js UMD build exposes a global `supabase` object with createClient.
// We immediately shadow it with the actual client instance.
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
