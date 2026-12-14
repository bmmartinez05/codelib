import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://tgpgvomgznoiucwyghtx.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRncGd2b21nem5vaXVjd3lnaHR4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNzM3MzAsImV4cCI6MjExMjg0OTczMH0.XOc3vdlYz41sNl6R3hEzTZAg1ZqbklN3HkQAJbsnqxg";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
