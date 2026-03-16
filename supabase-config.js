// ══════════════════════════════════════════════════════
//  Supabase Client Configuration
// ══════════════════════════════════════════════════════

const SUPABASE_URL = 'https://oltktocidlyhzdhzfxsw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9sdGt0b2NpZGx5aHpkaHpmeHN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NzU4NDUsImV4cCI6MjA4ODE1MTg0NX0.wsZbUQSvfNToUmW1wiJyjFez0ByqoiPvsI8_7MSM668';

// Overwrite the library reference with the initialized client
window.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
