/* ══════════════════════════════════════════════════════
    StudentHub — Landing Page Script
    Checks for an active session and redirects by role.
    ══════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            // Redirect to the correct dashboard based on role.
            const { data: profile } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .single();

            if (profile && profile.role === 'student') {
                window.location.href = 'dashboard.html';
            } else if (profile && profile.role === 'admin') {
                window.location.href = 'admin.html';
            }
        }
    } catch (e) {
        // No session or error — stay on landing
    }
});
