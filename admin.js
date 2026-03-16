/* ══════════════════════════════════════════════════════
   StudentHub — Admin SPA Logic  (Supabase-backed)
   ══════════════════════════════════════════════════════ */

let adminUser = null;
let adminProfile = null;
let adminCurrentDetailId = null;
let selectedIds = new Set();
let allInboxRequests = [];
let responseTemplates = [];
let announcementsData = [];
let editingAnnouncementId = null;

/* ──────────────────────────────────
   1. SESSION & AUTH
   ────────────────────────────────── */
async function checkAdminSession() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { window.location.href = 'login.html'; return; }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    let rawRole = profile?.role || user?.user_metadata?.role || user?.app_metadata?.role || null;

    // Fallback for legacy data where profile might be keyed by a different id.
    if (!rawRole && user?.email) {
        const { data: emailProfiles } = await supabase
            .from('profiles')
            .select('role')
            .eq('email', user.email)
            .limit(1);
        rawRole = (emailProfiles && emailProfiles[0] && emailProfiles[0].role) || null;
    }

    const role = (rawRole || '').toString().trim().toLowerCase();
    if (role !== 'admin' && role !== 'administrator') {
        await supabase.auth.signOut();
        window.location.href = 'login.html';
        return;
    }

    let ensuredProfile = profile;
    if (!ensuredProfile) {
        const fallbackProfile = {
            id: user.id,
            full_name: user.user_metadata?.full_name || 'Admin',
            email: user.email,
            role: 'admin'
        };
        await supabase.from('profiles').upsert(fallbackProfile, { onConflict: 'id' });
        const { data: freshProfile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
        ensuredProfile = freshProfile || fallbackProfile;
    }

    adminUser = user;
    adminProfile = ensuredProfile;
    const name = ensuredProfile.full_name || 'Admin';
    const initials = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    document.getElementById('admin-avatar').textContent = initials;
    document.getElementById('admin-name').textContent = name;

    // Restore avatar photo if saved
    updateAdminTopbarAvatar(ensuredProfile.avatar_url || null);

    loadAdminDashboard();
    loadTemplates();
}

async function adminLogout() {
    await supabase.auth.signOut();
    window.location.href = 'login.html';
}

function toggleAdminProfile() {
    const d = document.getElementById('admin-profile-dropdown');
    if (d) d.classList.toggle('hidden');
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('#admin-profile-trigger')) {
        const d = document.getElementById('admin-profile-dropdown');
        if (d) d.classList.add('hidden');
    }
});

/* ──────────────────────────────────
   2. NAVIGATION
   ────────────────────────────────── */
function showAdminPage(name) {
    document.querySelectorAll('.app-section').forEach(s => s.classList.add('hidden'));
    const section = document.getElementById('admin-' + name);
    if (section) section.classList.remove('hidden');

    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const nav = document.getElementById('anav-' + name);
    if (nav) nav.classList.add('active');

    const titles = { dashboard: 'Dashboard', inbox: 'Requests Inbox', detail: 'Request Details', settings: 'Settings', users: 'Users' };
    document.getElementById('admin-topbar-title').textContent = titles[name] || '';

    if (name === 'dashboard') loadAdminDashboard();
    if (name === 'inbox') loadInbox();
    if (name === 'settings') loadSettings();
    if (name === 'users') loadUsers();
}

/* ──────────────────────────────────
   3. DASHBOARD
   ────────────────────────────────── */
async function loadAdminDashboard() {
    const { data: requests } = await supabase.from('requests').select('id, status, type, created_at');
    const all = requests || [];

    const counts = { Pending: 0, 'In Progress': 0, Resolved: 0, Rejected: 0 };
    all.forEach(r => { if (counts[r.status] !== undefined) counts[r.status]++; });

    document.getElementById('at-pending').textContent = counts['Pending'];
    document.getElementById('at-progress').textContent = counts['In Progress'];
    document.getElementById('at-resolved').textContent = counts['Resolved'];
    document.getElementById('at-rejected').textContent = counts['Rejected'];

    // Today & last 7 days
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const weekAgo = new Date(now - 7 * 86400000).toISOString();

    const today = all.filter(r => r.created_at && r.created_at.startsWith(todayStr)).length;
    const week = all.filter(r => r.created_at && r.created_at >= weekAgo).length;
    document.getElementById('at-today').textContent = today;
    document.getElementById('at-week').textContent = week;

    // Charts
    drawTypeChart(all);
    drawTimeChart(all);
}

/* ──────────────────────────────────
   4. CANVAS CHARTS
   ────────────────────────────────── */
function drawTypeChart(requests) {
    const canvas = document.getElementById('chart-type');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = 220 * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = '220px';
    ctx.scale(dpr, dpr);
    const w = rect.width, h = 220;

    const types = ['Concern', 'Appointment', 'Inquiry'];
    const colors = ['#3b82f6', '#8b5cf6', '#06b6d4'];
    const counts = types.map(t => requests.filter(r => r.type === t).length);
    const max = Math.max(...counts, 1);

    ctx.clearRect(0, 0, w, h);

    const barW = 60, gap = 40;
    const totalW = types.length * barW + (types.length - 1) * gap;
    const startX = (w - totalW) / 2;
    const barArea = h - 60;

    types.forEach((type, i) => {
        const x = startX + i * (barW + gap);
        const barH = (counts[i] / max) * barArea;
        const y = h - 30 - barH;

        // Bar
        const grad = ctx.createLinearGradient(x, y, x, h - 30);
        grad.addColorStop(0, colors[i]);
        grad.addColorStop(1, colors[i] + '40');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [6, 6, 0, 0]);
        ctx.fill();

        // Value
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '700 14px JetBrains Mono';
        ctx.textAlign = 'center';
        ctx.fillText(counts[i], x + barW / 2, y - 8);

        // Label
        ctx.fillStyle = '#64748b';
        ctx.font = '500 11px Sora';
        ctx.fillText(type, x + barW / 2, h - 10);
    });
}

function drawTimeChart(requests) {
    const canvas = document.getElementById('chart-time');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = 220 * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = '220px';
    ctx.scale(dpr, dpr);
    const w = rect.width, h = 220;

    // Last 7 days
    const days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        days.push(d.toISOString().split('T')[0]);
    }

    const counts = days.map(day => requests.filter(r => r.created_at && r.created_at.startsWith(day)).length);
    const max = Math.max(...counts, 1);

    ctx.clearRect(0, 0, w, h);

    const padL = 40, padR = 20, padT = 20, padB = 40;
    const chartW = w - padL - padR;
    const chartH = h - padT - padB;

    // Grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const y = padT + (chartH / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '400 10px JetBrains Mono';
        ctx.textAlign = 'right';
        ctx.fillText(Math.round(max * (4 - i) / 4), padL - 8, y + 4);
    }

    // Line
    const points = counts.map((c, i) => ({
        x: padL + (chartW / (days.length - 1)) * i,
        y: padT + chartH - (c / max) * chartH
    }));

    // Fill area
    ctx.beginPath();
    ctx.moveTo(points[0].x, padT + chartH);
    points.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(points[points.length - 1].x, padT + chartH);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
    grad.addColorStop(0, 'rgba(99, 102, 241, 0.3)');
    grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Line stroke
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Dots
    points.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#6366f1';
        ctx.fill();
        ctx.strokeStyle = '#0a0f1e';
        ctx.lineWidth = 2;
        ctx.stroke();
    });

    // Labels
    ctx.fillStyle = '#64748b';
    ctx.font = '400 10px Sora';
    ctx.textAlign = 'center';
    days.forEach((day, i) => {
        const d = new Date(day + 'T00:00:00');
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        ctx.fillText(label, points[i].x, h - 10);
    });
}

/* ──────────────────────────────────
   5. INBOX
   ────────────────────────────────── */
async function loadInbox() {
    let query = supabase
        .from('requests')
        .select('*, profiles!requests_student_id_fkey(full_name, student_no, year_level, email)');

    const status = document.getElementById('admin-filter-status').value;
    if (status) query = query.eq('status', status);

    const type = document.getElementById('admin-filter-type').value;
    if (type) query = query.eq('type', type);

    const from = document.getElementById('admin-filter-from').value;
    if (from) query = query.gte('created_at', from + 'T00:00:00');

    const to = document.getElementById('admin-filter-to').value;
    if (to) query = query.lte('created_at', to + 'T23:59:59');

    const sort = document.getElementById('admin-sort').value;
    query = query.order('created_at', { ascending: sort === 'oldest' });

    const { data } = await query;
    let requests = data || [];

    // Client-side search
    const search = (document.getElementById('admin-search').value || '').toLowerCase();
    if (search) {
        requests = requests.filter(r =>
            r.subject.toLowerCase().includes(search) ||
            (r.profiles && r.profiles.full_name && r.profiles.full_name.toLowerCase().includes(search)) ||
            (r.profiles && r.profiles.student_no && r.profiles.student_no.includes(search))
        );
    }

    allInboxRequests = requests;
    renderInbox(requests);
}

function renderInbox(requests) {
    const body = document.getElementById('admin-inbox-body');
    if (!body) return;

    if (requests.length === 0) {
        body.innerHTML = `<div class="empty-state">
            <div class="empty-icon">📥</div>
            <h3>No requests found</h3>
            <p>No requests match your current filters.</p>
        </div>`;
        return;
    }

    body.innerHTML = requests.map((r, i) => {
        const p = r.profiles || {};
        const icon = r.type === 'Concern' ? '🚨' : r.type === 'Appointment' ? '📅' : '💬';
        const badgeClass = 'badge badge-' + statusToBadge(r.status);
        const created = new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const updated = new Date(r.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const checked = selectedIds.has(r.id) ? 'checked' : '';

        return `<div class="admin-table-row">
            <div><input type="checkbox" ${checked} onchange="toggleSelect(${r.id}, this)"></div>
            <div style="color:var(--text3)">${r.id}</div>
            <div style="font-weight:600">${escHtml(p.full_name || '—')}</div>
            <div class="mono" style="font-size:12px;color:var(--text3)">${p.student_no || '—'}</div>
            <div style="font-size:12px">${p.year_level || '—'}</div>
            <div class="type-cell"><span class="type-icon">${icon}</span> ${r.type}</div>
            <div style="cursor:pointer;color:var(--accent)" onclick="showAdminDetail(${r.id})">${escHtml(r.subject)}</div>
            <div><span class="${badgeClass}">${r.status}</span></div>
            <div style="font-size:12px;color:var(--text3)">${created}</div>
            <div style="font-size:12px;color:var(--text3)">${updated}</div>
            <div class="actions-cell">
                <button class="btn btn-ghost btn-sm" onclick="showAdminDetail(${r.id})">View</button>
            </div>
        </div>`;
    }).join('');
}

/* ──────────────────────────────────
   6. BULK ACTIONS
   ────────────────────────────────── */
function toggleSelect(id, checkbox) {
    if (checkbox.checked) selectedIds.add(id);
    else selectedIds.delete(id);
    updateBulkBar();
}

function toggleSelectAll() {
    const all = document.getElementById('select-all').checked;
    const checkboxes = document.querySelectorAll('#admin-inbox-body input[type=checkbox]');
    selectedIds.clear();
    if (all) {
        allInboxRequests.forEach(r => selectedIds.add(r.id));
    }
    checkboxes.forEach(cb => cb.checked = all);
    updateBulkBar();
}

function updateBulkBar() {
    const bar = document.getElementById('bulk-bar');
    const count = document.getElementById('bulk-count');
    if (selectedIds.size > 0) {
        bar.classList.add('active');
        count.textContent = selectedIds.size;
    } else {
        bar.classList.remove('active');
    }
}

function clearBulk() {
    selectedIds.clear();
    document.getElementById('select-all').checked = false;
    document.querySelectorAll('#admin-inbox-body input[type=checkbox]').forEach(cb => cb.checked = false);
    updateBulkBar();
}

async function bulkAction(newStatus) {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);

    for (const id of ids) {
        await supabase.from('requests').update({ status: newStatus }).eq('id', id);
        await supabase.from('request_timeline').insert([{
            request_id: id,
            action: 'Status changed to ' + newStatus,
            performed_by: adminUser.id,
            note: 'Bulk action by admin.'
        }]);
    }

    showToast(`${ids.length} request(s) marked as "${newStatus}".`);
    clearBulk();
    loadInbox();
}

/* ──────────────────────────────────
   7. CSV EXPORT
   ────────────────────────────────── */
function exportCSV() {
    if (allInboxRequests.length === 0) { showToast('No data to export.', 'error'); return; }

    const headers = ['ID', 'Student', 'Student No', 'Year', 'Type', 'Subject', 'Category', 'Status', 'Created', 'Updated'];
    const rows = allInboxRequests.map(r => {
        const p = r.profiles || {};
        return [
            r.id,
            p.full_name || '',
            p.student_no || '',
            p.year_level || '',
            r.type,
            '"' + (r.subject || '').replace(/"/g, '""') + '"',
            r.category,
            r.status,
            r.created_at,
            r.updated_at
        ].join(',');
    });

    const csv = headers.join(',') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'studenthub_requests_' + new Date().toISOString().split('T')[0] + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exported successfully!');
}

/* ──────────────────────────────────
   8. REQUEST DETAIL
   ────────────────────────────────── */
async function showAdminDetail(id) {
    adminCurrentDetailId = id;
    showAdminPage('detail');

    const { data: req } = await supabase
        .from('requests')
        .select('*, profiles!requests_student_id_fkey(full_name, student_no, year_level, email)')
        .eq('id', id)
        .single();

    if (!req) { showToast('Request not found.', 'error'); showAdminPage('inbox'); return; }

    const p = req.profiles || {};
    const setText = (elId, val) => { const e = document.getElementById(elId); if (e) e.textContent = val || '—'; };

    setText('adet-subject', req.subject);
    setText('adet-subject-crumb', req.subject);
    setText('adet-type', req.type);
    setText('adet-category', req.category);
    setText('adet-status', req.status);
    setText('adet-created', new Date(req.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    setText('adet-updated', new Date(req.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    setText('adet-desc', req.description);

    // Student info
    setText('adet-student-name', p.full_name);
    setText('adet-student-no', p.student_no);
    setText('adet-student-year', p.year_level);
    setText('adet-student-email', p.email);

    // Status badge
    const badge = document.getElementById('adet-status-badge');
    if (badge) { badge.className = 'badge badge-' + statusToBadge(req.status); badge.textContent = req.status; }

    // Appointment info
    const apptRow = document.getElementById('adet-appt-row');
    if (req.type === 'Appointment' && req.preferred_date) {
        apptRow.style.display = 'flex';
        setText('adet-appt-info', `${req.preferred_date} · ${req.preferred_time || ''} · ${req.mode || ''}`);
    } else {
        apptRow.style.display = 'none';
    }

    // Admin tools
    document.getElementById('adet-status-select').value = req.status;
    document.getElementById('adet-note').value = req.admin_note || '';

    // Load templates into dropdown
    const tmplSelect = document.getElementById('adet-template');
    tmplSelect.innerHTML = '<option value="">Select a template…</option>';
    responseTemplates.forEach(t => {
        tmplSelect.innerHTML += `<option value="${t.id}">${escHtml(t.title)}</option>`;
    });

    // Load audit log
    const { data: timeline } = await supabase.from('request_timeline').select('*, profiles(full_name)')
        .eq('request_id', id).order('created_at', { ascending: false });

    const auditEl = document.getElementById('adet-audit');
    const tl = timeline || [];
    if (tl.length === 0) {
        auditEl.innerHTML = '<div style="color:var(--text3);font-size:13px">No entries yet.</div>';
    } else {
        auditEl.innerHTML = tl.map(item => {
            const who = item.profiles ? item.profiles.full_name : 'System';
            const time = new Date(item.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            return `<div class="audit-item">
                <div class="audit-dot"></div>
                <div>
                    <div class="audit-text"><strong>${escHtml(who)}</strong>: ${escHtml(item.action)}</div>
                    ${item.note ? `<div class="audit-text" style="color:var(--text3)">${escHtml(item.note)}</div>` : ''}
                    <div class="audit-time">${time}</div>
                </div>
            </div>`;
        }).join('');
    }
}

function applyTemplate() {
    const select = document.getElementById('adet-template');
    const tmpl = responseTemplates.find(t => t.id == select.value);
    if (tmpl) document.getElementById('adet-note').value = tmpl.content;
}

async function quickStatus(status) {
    document.getElementById('adet-status-select').value = status;
    await saveAdminChanges();
}

async function saveAdminChanges() {
    const status = document.getElementById('adet-status-select').value;
    const note = document.getElementById('adet-note').value.trim();

    if (status === 'Rejected' && !note) {
        showToast('Admin note is required when rejecting a request.', 'error');
        return;
    }

    const { error } = await supabase.from('requests')
        .update({ status, admin_note: note || null })
        .eq('id', adminCurrentDetailId);

    if (error) { showToast('Failed: ' + error.message, 'error'); return; }

    // Timeline entry
    await supabase.from('request_timeline').insert([{
        request_id: adminCurrentDetailId,
        action: 'Status changed to ' + status,
        performed_by: adminUser.id,
        note: note || null
    }]);

    // Notification for student
    const { data: req } = await supabase.from('requests').select('student_id, subject').eq('id', adminCurrentDetailId).single();
    if (req) {
        await supabase.from('notifications').insert([{
            user_id: req.student_id,
            message: `Your request "${req.subject}" has been updated to "${status}".`,
            request_id: adminCurrentDetailId
        }]);
    }

    showToast('Changes saved successfully!');
    showAdminDetail(adminCurrentDetailId);
}

/* ──────────────────────────────────
   9. ADMIN DELETE
   ────────────────────────────────── */
function openAdminDeleteModal() {
    const modal = document.getElementById('admin-delete-modal');
    modal.classList.remove('hidden');
    document.getElementById('admin-del-confirm').value = '';
    document.getElementById('admin-del-reason').value = '';
    document.getElementById('admin-del-check').checked = false;
    document.getElementById('admin-del-btn').disabled = true;
}

function closeAdminDeleteModal() {
    document.getElementById('admin-delete-modal').classList.add('hidden');
}

function checkAdminDeleteConfirm() {
    const typed = document.getElementById('admin-del-confirm').value === 'DELETE';
    const checked = document.getElementById('admin-del-check').checked;
    const reason = document.getElementById('admin-del-reason').value;
    document.getElementById('admin-del-btn').disabled = !(typed && checked && reason);
}

async function confirmAdminDelete() {
    const reason = document.getElementById('admin-del-reason').value;

    // Log before delete
    await supabase.from('request_timeline').insert([{
        request_id: adminCurrentDetailId,
        action: 'Request deleted by admin',
        performed_by: adminUser.id,
        note: 'Reason: ' + reason
    }]);

    const { error } = await supabase.from('requests').delete().eq('id', adminCurrentDetailId);
    if (error) { showToast('Failed: ' + error.message, 'error'); return; }

    closeAdminDeleteModal();
    showToast('Request deleted.');
    showAdminPage('inbox');
}

/* ──────────────────────────────────
   10.5 USERS LIST
   ────────────────────────────────── */

let allUsersData = [];
let usersCurrentPage = 1;
const USERS_PER_PAGE = 15;
let currentUserForDelete = null;

async function loadUsers() {
    const body = document.getElementById('users-table-body');
    if (body) body.innerHTML = '<div class="empty-state"><div class="empty-icon"><i data-lucide="loader" class="icon-md"></i></div><p>Loading users…</p></div>';

    // Fetch all profiles
    const { data: profiles, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) { showToast('Failed to load users: ' + error.message, 'error'); return; }

    let users = profiles || [];

    // Fetch request counts per user
    const { data: reqCounts } = await supabase
        .from('requests')
        .select('student_id');

    const countMap = {};
    (reqCounts || []).forEach(r => {
        countMap[r.student_id] = (countMap[r.student_id] || 0) + 1;
    });

    users = users.map(u => ({ ...u, requestCount: countMap[u.id] || 0 }));

    // --- Stats ---
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const totalStudents = users.filter(u => u.role === 'student').length;
    const totalAdmins = users.filter(u => u.role === 'admin').length;
    const newThisWeek = users.filter(u => u.created_at && u.created_at >= weekAgo).length;
    // "Confirmed" = has student_no filled (proxy for profile completed)
    const confirmed = users.filter(u => u.student_no).length;

    const setNum = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setNum('us-total', totalStudents);
    setNum('us-active', confirmed);
    setNum('us-new', newThisWeek);
    setNum('us-admins', totalAdmins);

    // --- Client-side filters ---
    const search = (document.getElementById('users-search')?.value || '').toLowerCase();
    const roleFilter = document.getElementById('users-filter-role')?.value || '';
    const yearFilter = document.getElementById('users-filter-year')?.value || '';

    let filtered = users;
    if (search) {
        filtered = filtered.filter(u =>
            (u.full_name && u.full_name.toLowerCase().includes(search)) ||
            (u.student_no && u.student_no.includes(search)) ||
            (u.email && u.email.toLowerCase().includes(search))
        );
    }
    if (roleFilter) filtered = filtered.filter(u => u.role === roleFilter);
    if (yearFilter) filtered = filtered.filter(u => u.year_level === yearFilter);

    allUsersData = filtered;
    usersCurrentPage = 1;
    renderUsersPage();
    lucide.createIcons();
}

function renderUsersPage() {
    const body = document.getElementById('users-table-body');
    if (!body) return;

    const start = (usersCurrentPage - 1) * USERS_PER_PAGE;
    const pageUsers = allUsersData.slice(start, start + USERS_PER_PAGE);

    if (allUsersData.length === 0) {
        body.innerHTML = `<div class="empty-state">
            <div class="empty-icon"><i data-lucide="users" class="icon-md"></i></div>
            <h3>No users found</h3>
            <p>No users match your current filters.</p>
        </div>`;
        renderUsersPagination();
        lucide.createIcons();
        return;
    }

    body.innerHTML = pageUsers.map((u, i) => {
        const initials = (u.full_name || '?').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
        const avatarHtml = u.avatar_url
            ? `<img src="${u.avatar_url}" style="width:32px;height:32px;border-radius:8px;object-fit:cover;" alt="avatar">`
            : `<div class="user-row-avatar">${initials}</div>`;
        const roleBadge = u.role === 'admin'
            ? `<span class="badge" style="background:rgba(139,92,246,0.15);color:#8b5cf6;font-size:11px">Admin</span>`
            : `<span class="badge" style="background:rgba(99,102,241,0.12);color:#6366f1;font-size:11px">Student</span>`;
        const joined = u.created_at
            ? new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : '—';
        return `<div class="users-table-row">
            <div style="color:var(--text3);font-size:12px">${start + i + 1}</div>
            <div>${avatarHtml}</div>
            <div style="font-weight:600">${escHtml(u.full_name || '—')}</div>
            <div class="mono" style="font-size:12px;color:var(--text3)">${u.student_no || '—'}</div>
            <div style="font-size:12px">${u.year_level || '—'}</div>
            <div style="font-size:12px;color:var(--text3);word-break:break-all">${escHtml(u.email || '—')}</div>
            <div>${roleBadge}</div>
            <div class="mono" style="font-size:12px;text-align:center">${u.requestCount}</div>
            <div style="font-size:12px;color:var(--text3)">${joined}</div>
            <div class="actions-cell">
                <button class="btn btn-ghost btn-sm" onclick="openUserDetailModal('${u.id}')">
                    <i data-lucide="eye" class="icon-xs"></i> View
                </button>
            </div>
        </div>`;
    }).join('');

    renderUsersPagination();
    lucide.createIcons();
}

function renderUsersPagination() {
    const container = document.getElementById('users-pagination');
    if (!container) return;
    const totalPages = Math.ceil(allUsersData.length / USERS_PER_PAGE);

    if (totalPages <= 1) { container.innerHTML = ''; return; }

    let html = `<div class="pagination-row">`;
    html += `<button class="btn btn-ghost btn-sm" ${usersCurrentPage === 1 ? 'disabled' : ''} onclick="usersGoPage(${usersCurrentPage - 1})"><i data-lucide="chevron-left" class="icon-xs"></i> Prev</button>`;
    for (let p = 1; p <= totalPages; p++) {
        html += `<button class="btn btn-sm ${p === usersCurrentPage ? 'btn-primary' : 'btn-ghost'}" onclick="usersGoPage(${p})">${p}</button>`;
    }
    html += `<button class="btn btn-ghost btn-sm" ${usersCurrentPage === totalPages ? 'disabled' : ''} onclick="usersGoPage(${usersCurrentPage + 1})">Next <i data-lucide="chevron-right" class="icon-xs"></i></button>`;
    html += `</div>`;
    container.innerHTML = html;
    lucide.createIcons();
}

function usersGoPage(page) {
    const total = Math.ceil(allUsersData.length / USERS_PER_PAGE);
    if (page < 1 || page > total) return;
    usersCurrentPage = page;
    renderUsersPage();
}

// --- User Detail Modal ---
async function openUserDetailModal(userId) {
    const user = allUsersData.find(u => u.id === userId);
    if (!user) return;

    currentUserForDelete = user;

    const modal = document.getElementById('user-detail-modal');
    if (modal) modal.classList.remove('hidden');

    // Fill avatar
    const avatarEl = document.getElementById('umd-avatar');
    const initials = (user.full_name || '?').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    if (avatarEl) {
        if (user.avatar_url) {
            avatarEl.innerHTML = `<img src="${user.avatar_url}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" alt="avatar">`;
            avatarEl.style.padding = '0';
        } else {
            avatarEl.textContent = initials;
            avatarEl.style.padding = '';
        }
    }

    const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val || '—'; };
    set('umd-name', user.full_name);
    set('umd-student-no', user.student_no);
    set('umd-year', user.year_level);
    set('umd-email', user.email);
    set('umd-role', user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : '—');
    set('umd-joined', user.created_at ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '—');
    set('umd-requests', user.requestCount !== undefined ? user.requestCount : '—');

    // Role badge
    const roleBadge = document.getElementById('umd-role-badge');
    if (roleBadge) {
        roleBadge.textContent = user.role || 'student';
        roleBadge.style.background = user.role === 'admin' ? 'rgba(139,92,246,0.15)' : 'rgba(99,102,241,0.12)';
        roleBadge.style.color = user.role === 'admin' ? '#8b5cf6' : '#6366f1';
    }

    // Prevent deleting self
    const deleteBtn = document.getElementById('umd-delete-btn');
    if (deleteBtn) deleteBtn.disabled = adminUser && adminUser.id === userId;

    // Load recent requests
    const recentEl = document.getElementById('umd-recent-requests');
    if (recentEl) {
        recentEl.textContent = 'Loading…';
        const { data: reqs } = await supabase
            .from('requests')
            .select('id, subject, status, created_at')
            .eq('student_id', userId)
            .order('created_at', { ascending: false })
            .limit(5);

        const list = reqs || [];
        if (list.length === 0) {
            recentEl.textContent = 'No requests submitted.';
        } else {
            recentEl.innerHTML = list.map(r => {
                const badgeClass = 'badge badge-' + statusToBadge(r.status);
                const date = new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                return `<div class="user-recent-req">
                    <span style="flex:1;font-weight:500">${escHtml(r.subject)}</span>
                    <span class="${badgeClass}" style="font-size:10px">${r.status}</span>
                    <span style="font-size:11px;color:var(--text3);white-space:nowrap">${date}</span>
                </div>`;
            }).join('');
        }
    }

    lucide.createIcons();
}

function closeUserDetailModal() {
    const modal = document.getElementById('user-detail-modal');
    if (modal) modal.classList.add('hidden');
}

// --- User Delete ---
function openUserDeleteFromModal() {
    closeUserDetailModal();
    openUserDeleteModal();
}

function openUserDeleteModal() {
    if (!currentUserForDelete) return;
    const modal = document.getElementById('user-delete-modal');
    if (modal) modal.classList.remove('hidden');
    const info = document.getElementById('user-del-info');
    if (info) info.textContent = `Delete "${currentUserForDelete.full_name || currentUserForDelete.email}"? This will permanently remove their profile and cannot be undone.`;
    const confirmInput = document.getElementById('user-del-confirm');
    if (confirmInput) confirmInput.value = '';
    const check = document.getElementById('user-del-check');
    if (check) check.checked = false;
    const btn = document.getElementById('user-del-btn');
    if (btn) btn.disabled = true;
}

function closeUserDeleteModal() {
    const modal = document.getElementById('user-delete-modal');
    if (modal) modal.classList.add('hidden');
}

function checkUserDeleteConfirm() {
    const typed = document.getElementById('user-del-confirm')?.value === 'DELETE';
    const checked = document.getElementById('user-del-check')?.checked;
    const btn = document.getElementById('user-del-btn');
    if (btn) btn.disabled = !(typed && checked);
}

async function confirmUserDelete() {
    if (!currentUserForDelete) return;
    const userId = currentUserForDelete.id;

    const btn = document.getElementById('user-del-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }

    try {
        // Calls the SECURITY DEFINER PostgreSQL function — no CLI needed
        const { error } = await supabase.rpc('delete_user_by_admin', {
            target_user_id: userId
        });

        if (error) {
            showToast('Failed: ' + error.message, 'error');
            return;
        }

        closeUserDeleteModal();
        currentUserForDelete = null;
        showToast('User deleted. Their email can now be re-used to register.');
        loadUsers();

    } catch (err) {
        showToast('Network error: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Delete User'; }
    }
}

/* ──────────────────────────────────
   10. SETTINGS
   ────────────────────────────────── */
async function loadSettings() {
    loadAdminProfile();
    loadCategories();
    loadSlots();
    loadTemplateSettings();
    loadAnnouncementSettings();
}

// --- Admin Profile ---
function loadAdminProfile() {
    if (!adminUser || !adminProfile) return;
    const name = adminProfile.full_name || 'Admin';
    const el = document.getElementById('admin-profile-name');
    if (el) el.textContent = name;
    const emailEl = document.getElementById('admin-profile-email');
    if (emailEl) emailEl.textContent = adminUser.email || '—';

    // Avatar
    const lgText = document.getElementById('admin-avatar-lg');
    const lgImg = document.getElementById('admin-avatar-lg-img');
    const initials = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    if (adminProfile.avatar_url) {
        if (lgText) lgText.style.display = 'none';
        if (lgImg) { lgImg.src = adminProfile.avatar_url; lgImg.style.display = 'block'; }
    } else {
        if (lgText) { lgText.textContent = initials; lgText.style.display = 'flex'; }
        if (lgImg) lgImg.style.display = 'none';
    }
}

async function uploadAdminAvatar(input) {
    const file = input.files[0];
    if (!file) return;

    const maxSize = 2 * 1024 * 1024;
    if (file.size > maxSize) { showToast('Image must be under 2MB.', 'error'); return; }

    showToast('Uploading photo…');

    const ext = file.name.split('.').pop().toLowerCase();
    const path = `${adminUser.id}/avatar.${ext}`;

    const { error: upErr } = await supabase.storage
        .from('profile-avatars')
        .upload(path, file, { upsert: true, contentType: file.type });

    if (upErr) { showToast('Upload failed: ' + upErr.message, 'error'); return; }

    const { data: signed } = await supabase.storage
        .from('profile-avatars')
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);

    if (!signed) { showToast('Could not get image URL.', 'error'); return; }

    const url = signed.signedUrl;

    const { error: dbErr } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', adminUser.id);

    if (dbErr) { showToast('Saved file but failed to update profile: ' + dbErr.message, 'error'); return; }

    adminProfile.avatar_url = url;

    // Update Settings card
    const lgText = document.getElementById('admin-avatar-lg');
    const lgImg = document.getElementById('admin-avatar-lg-img');
    if (lgText) lgText.style.display = 'none';
    if (lgImg) { lgImg.src = url; lgImg.style.display = 'block'; }

    // Update topbar chip
    updateAdminTopbarAvatar(url);

    input.value = '';
    showToast('Profile photo updated!');
}

function updateAdminTopbarAvatar(url) {
    const chip = document.getElementById('admin-avatar');
    if (!chip) return;
    if (url) {
        chip.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;" alt="avatar">`;
        chip.style.padding = '0';
    } else {
        const name = adminProfile?.full_name || 'A';
        chip.innerHTML = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
        chip.style.padding = '';
    }
}

async function changeAdminPassword() {
    const newPass = document.getElementById('admin-new-pass').value;
    const confirm = document.getElementById('admin-confirm-pass').value;

    if (!newPass || !confirm) { showToast('Please fill in both password fields.', 'error'); return; }
    if (newPass !== confirm) { showToast('Passwords do not match.', 'error'); return; }
    if (newPass.length < 8) { showToast('Password must be at least 8 characters.', 'error'); return; }

    const { error } = await supabase.auth.updateUser({ password: newPass });
    if (error) { showToast('Failed: ' + error.message, 'error'); return; }

    document.getElementById('admin-new-pass').value = '';
    document.getElementById('admin-confirm-pass').value = '';
    showToast('Password updated successfully!');
}

function togglePwField(id, btn) {
    const input = document.getElementById(id);
    if (!input) return;
    if (input.type === 'password') { input.type = 'text'; btn.textContent = '🙈'; }
    else { input.type = 'password'; btn.textContent = '👁'; }
}

// --- Categories ---
async function loadCategories() {
    const { data } = await supabase.from('categories').select('*').order('name');
    const container = document.getElementById('settings-categories');
    if (!container) return;
    const cats = data || [];
    container.innerHTML = cats.map(c => `<div class="settings-item">
        <span>${escHtml(c.name)}</span>
        <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="deleteCategory(${c.id})">✕</button>
    </div>`).join('') || '<div style="color:var(--text3);font-size:13px">No categories.</div>';
}

async function addCategory() {
    const input = document.getElementById('new-category');
    const name = input.value.trim();
    if (!name) return;
    const { error } = await supabase.from('categories').insert([{ name }]);
    if (error) { showToast('Failed: ' + error.message, 'error'); return; }
    input.value = '';
    loadCategories();
    showToast('Category added.');
}

async function deleteCategory(id) {
    await supabase.from('categories').delete().eq('id', id);
    loadCategories();
}

// --- Slots ---
async function loadSlots() {
    const { data } = await supabase.from('appointment_slots').select('*').order('id');
    const container = document.getElementById('settings-slots');
    if (!container) return;
    const slots = data || [];
    container.innerHTML = slots.map(s => `<div class="settings-item">
        <span>${s.day_of_week} · ${s.start_time} – ${s.end_time}</span>
        <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="deleteSlot(${s.id})">✕</button>
    </div>`).join('') || '<div style="color:var(--text3);font-size:13px">No slots.</div>';
}

async function addSlot() {
    const day = document.getElementById('new-slot-day').value;
    const start = document.getElementById('new-slot-start').value.trim();
    const end = document.getElementById('new-slot-end').value.trim();
    if (!start || !end) { showToast('Fill in start and end times.', 'error'); return; }
    const { error } = await supabase.from('appointment_slots').insert([{ day_of_week: day, start_time: start, end_time: end }]);
    if (error) { showToast('Failed: ' + error.message, 'error'); return; }
    document.getElementById('new-slot-start').value = '';
    document.getElementById('new-slot-end').value = '';
    loadSlots();
    showToast('Slot added.');
}

async function deleteSlot(id) {
    await supabase.from('appointment_slots').delete().eq('id', id);
    loadSlots();
}

// --- Templates ---
async function loadTemplates() {
    const { data } = await supabase.from('response_templates').select('*').order('id');
    responseTemplates = data || [];
}

async function loadTemplateSettings() {
    await loadTemplates();
    const container = document.getElementById('settings-templates');
    if (!container) return;
    container.innerHTML = responseTemplates.map(t => `<div class="template-item">
        <div style="display:flex;justify-content:space-between;align-items:center">
            <div class="tmpl-title">${escHtml(t.title)}</div>
            <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="deleteTemplate(${t.id})">✕</button>
        </div>
        <div class="tmpl-body">${escHtml(t.content)}</div>
    </div>`).join('') || '<div style="color:var(--text3);font-size:13px">No templates.</div>';
}

async function addTemplate() {
    const title = document.getElementById('new-tmpl-title').value.trim();
    const content = document.getElementById('new-tmpl-content').value.trim();
    if (!title || !content) { showToast('Fill in title and content.', 'error'); return; }
    const { error } = await supabase.from('response_templates').insert([{ title, content }]);
    if (error) { showToast('Failed: ' + error.message, 'error'); return; }
    document.getElementById('new-tmpl-title').value = '';
    document.getElementById('new-tmpl-content').value = '';
    loadTemplateSettings();
    showToast('Template added.');
}

async function deleteTemplate(id) {
    await supabase.from('response_templates').delete().eq('id', id);
    loadTemplateSettings();
}

// --- Announcements ---
async function loadAnnouncementSettings() {
    const container = document.getElementById('settings-announcements');
    if (container) {
        container.innerHTML = '<div style="color:var(--text3);font-size:13px;padding:8px 0">Loading announcements…</div>';
    }

    const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false });

    if (error) {
        if (container) {
            container.innerHTML = '<div style="color:var(--text3);font-size:13px;padding:8px 0">Announcements are not set up yet. Run supabase/announcements.sql first.</div>';
        }
        return;
    }

    announcementsData = data || [];

    if (!container) return;
    if (announcementsData.length === 0) {
        container.innerHTML = '<div style="color:var(--text3);font-size:13px;padding:8px 0">No announcements posted yet.</div>';
        return;
    }

    container.innerHTML = announcementsData.map(item => {
        const created = item.created_at
            ? new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : '—';
        return `<div class="announcement-admin-item${item.is_published ? '' : ' draft'}">
            <div class="announcement-admin-top">
                <div>
                    <div class="announcement-admin-title">${escHtml(item.title)}</div>
                    <div class="announcement-admin-meta">${created}</div>
                </div>
                <div class="announcement-admin-badges">
                    ${item.is_pinned ? '<span class="announcement-badge pinned">Pinned</span>' : ''}
                    <span class="announcement-badge ${item.is_published ? 'published' : 'draft'}">${item.is_published ? 'Published' : 'Draft'}</span>
                </div>
            </div>
            <div class="announcement-admin-body">${escHtml(item.content)}</div>
            <div class="announcement-admin-actions">
                <button class="btn btn-ghost btn-sm" onclick="editAnnouncement(${item.id})">Edit</button>
                <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="deleteAnnouncement(${item.id})">Delete</button>
            </div>
        </div>`;
    }).join('');
}

function editAnnouncement(id) {
    const item = announcementsData.find(announcement => announcement.id === id);
    if (!item) return;

    editingAnnouncementId = id;
    document.getElementById('ann-title').value = item.title || '';
    document.getElementById('ann-content').value = item.content || '';
    document.getElementById('ann-pinned').checked = !!item.is_pinned;
    document.getElementById('ann-published').checked = !!item.is_published;

    const saveBtn = document.getElementById('ann-save-btn');
    const resetBtn = document.getElementById('ann-reset-btn');
    if (saveBtn) saveBtn.textContent = 'Update Announcement';
    if (resetBtn) resetBtn.textContent = 'Cancel Edit';
}

function resetAnnouncementForm() {
    editingAnnouncementId = null;
    document.getElementById('ann-title').value = '';
    document.getElementById('ann-content').value = '';
    document.getElementById('ann-pinned').checked = false;
    document.getElementById('ann-published').checked = true;

    const saveBtn = document.getElementById('ann-save-btn');
    const resetBtn = document.getElementById('ann-reset-btn');
    if (saveBtn) saveBtn.textContent = 'Post Announcement';
    if (resetBtn) resetBtn.textContent = 'Clear';
}

async function saveAnnouncement() {
    const title = document.getElementById('ann-title').value.trim();
    const content = document.getElementById('ann-content').value.trim();
    const isPinned = document.getElementById('ann-pinned').checked;
    const isPublished = document.getElementById('ann-published').checked;
    const wasEditing = !!editingAnnouncementId;

    if (!title || !content) {
        showToast('Fill in the announcement title and content.', 'error');
        return;
    }

    const payload = {
        title,
        content,
        is_pinned: isPinned,
        is_published: isPublished,
        updated_at: new Date().toISOString()
    };

    let error = null;
    if (editingAnnouncementId) {
        ({ error } = await supabase.from('announcements').update(payload).eq('id', editingAnnouncementId));
    } else {
        ({ error } = await supabase.from('announcements').insert([{
            ...payload,
            created_by: adminUser.id
        }]));
    }

    if (error) {
        showToast('Failed: ' + error.message, 'error');
        return;
    }

    resetAnnouncementForm();
    loadAnnouncementSettings();
    showToast(wasEditing ? 'Announcement updated.' : 'Announcement posted.');
}

async function deleteAnnouncement(id) {
    if (!confirm('Delete this announcement?')) return;
    const { error } = await supabase.from('announcements').delete().eq('id', id);
    if (error) {
        showToast('Failed: ' + error.message, 'error');
        return;
    }
    if (editingAnnouncementId === id) resetAnnouncementForm();
    loadAnnouncementSettings();
    showToast('Announcement deleted.');
}

/* ──────────────────────────────────
   11. UTILITIES
   ────────────────────────────────── */
function statusToBadge(status) {
    return { 'Pending': 'pending', 'In Progress': 'progress', 'Resolved': 'resolved', 'Rejected': 'rejected' }[status] || 'pending';
}

function escHtml(str) {
    const d = document.createElement('div');
    d.textContent = str || '';
    return d.innerHTML;
}

function showToast(msg, type) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = (type === 'error' ? '⚠ ' : '✓ ') + msg;
    toast.style.borderColor = type === 'error' ? 'var(--red)' : 'var(--green)';
    toast.style.transform = 'translateY(0)';
    setTimeout(() => { toast.style.transform = 'translateY(80px)'; }, 3000);
}

/* ──────────────────────────────────
   12. INIT
   ────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    checkAdminSession();
});
