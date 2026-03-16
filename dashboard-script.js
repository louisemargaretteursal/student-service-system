/* ══════════════════════════════════════════════════════
   StudentHub — Dashboard Script (Supabase-backed)
   ══════════════════════════════════════════════════════ */

let currentUser = null;
let currentProfile = null;
let currentDetailId = null;
let currentTab = 'concern';

/* ──────────────────────────────────
   1. APP SECTION NAVIGATION
   ────────────────────────────────── */
function showAppPage(name) {
    document.querySelectorAll('.app-section').forEach(s => s.classList.add('hidden'));
    const section = document.getElementById('app-' + name);
    if (section) section.classList.remove('hidden');

    // Update sidebar active
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const navItem = document.getElementById('nav-' + name);
    if (navItem) navItem.classList.add('active');

    // Update topbar title
    const titles = {
        dashboard: 'Dashboard',
        requests: 'My Requests',
        create: 'New Request',
        details: 'Request Details',
        edit: 'Edit Request',
        profile: 'My Profile'
    };
    const topTitle = document.getElementById('topbar-page-name');
    if (topTitle) topTitle.textContent = titles[name] || 'Dashboard';

    if (name === 'dashboard') loadDashboard();
    if (name === 'requests') loadRequests();
    if (name === 'profile') loadProfile();
}

/* ──────────────────────────────────
   2. AUTH — SESSION CHECK
   ────────────────────────────────── */
async function checkSession() {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        currentUser = user;
        const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single();
        if (profile && profile.role === 'student') {
            currentProfile = profile;
            populateUserUI();
            loadDashboard();
            loadNotifications();
            return;
        }
    }
    // Not logged in — redirect to login
    window.location.href = 'login.html';
}

function populateUserUI() {
    if (!currentProfile) return;
    const name = currentProfile.full_name || 'Student';
    const initials = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    const avatarEl = document.getElementById('user-avatar');
    if (avatarEl) avatarEl.textContent = initials;
    const nameEl = document.getElementById('user-name');
    if (nameEl) nameEl.textContent = name;
    const yearEl = document.getElementById('user-year');
    if (yearEl) yearEl.textContent = currentProfile.year_level || '';

    // Show profile photo in topbar if saved
    updateTopbarAvatar(currentProfile.avatar_url || null);

    // Greeting
    const hour = new Date().getHours();
    let greeting = 'Good morning';
    if (hour >= 12 && hour < 18) greeting = 'Good afternoon';
    else if (hour >= 18) greeting = 'Good evening';
    const firstName = name.split(' ')[0];
    const greetEl = document.querySelector('#app-dashboard .page-header h1');
    if (greetEl) greetEl.textContent = `${greeting}, ${firstName} 👋`;
}

/* ──────────────────────────────────
   PROFILE — LOAD
   ────────────────────────────────── */
async function loadProfile() {
    if (!currentUser || !currentProfile) return;

    const p = currentProfile;
    const name = p.full_name || 'Student';
    const initials = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

    // Avatar — show photo if saved, else initials
    const avText = document.getElementById('prof-avatar-display');
    const avImg = document.getElementById('prof-avatar-img');
    if (p.avatar_url) {
        if (avText) avText.style.display = 'none';
        if (avImg) { avImg.src = p.avatar_url; avImg.style.display = 'block'; }
    } else {
        if (avText) { avText.textContent = initials; avText.style.display = 'flex'; }
        if (avImg) avImg.style.display = 'none';
    }

    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '—'; };
    setText('prof-display-name', name);
    setText('prof-display-meta', (p.year_level || '') + (p.student_no ? ' · ' + p.student_no : ''));
    setText('prof-display-email', p.email || currentUser.email || '—');

    // Info rows (view mode)
    setText('prof-view-name', name);
    setText('prof-view-studno', p.student_no || '—');
    setText('prof-view-year', p.year_level || '—');
    setText('prof-view-email', p.email || currentUser.email || '—');
    const since = currentUser.created_at
        ? new Date(currentUser.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
        : '—';
    setText('prof-view-since', since);

    // Pre-fill edit fields
    const nameInp = document.getElementById('prof-edit-name');
    if (nameInp) nameInp.value = name;
    const studnoInp = document.getElementById('prof-edit-studno');
    if (studnoInp) studnoInp.value = p.student_no || '';
    const yearSel = document.getElementById('prof-edit-year');
    if (yearSel) yearSel.value = p.year_level || '';
    const emailInp = document.getElementById('prof-edit-email');
    if (emailInp) emailInp.value = p.email || currentUser.email || '';

    // Request stats
    const { data: reqs } = await supabase
        .from('requests')
        .select('status')
        .eq('student_id', currentUser.id);

    const all = reqs || [];
    setText('prof-stat-total', String(all.length));
    setText('prof-stat-pending', String(all.filter(r => r.status === 'Pending').length));
    setText('prof-stat-resolved', String(all.filter(r => r.status === 'Resolved').length));
    setText('prof-stat-progress', String(all.filter(r => r.status === 'In Progress').length));
}

/* ──────────────────────────────────
   PROFILE — AVATAR UPLOAD
   ────────────────────────────────── */
async function uploadAvatar(input) {
    const file = input.files[0];
    if (!file) return;

    const maxSize = 2 * 1024 * 1024; // 2MB
    if (file.size > maxSize) { showToast('Image must be under 2MB.', 'error'); return; }

    showToast('Uploading photo…');

    // Delete old avatar first (ignore errors)
    if (currentProfile.avatar_url) {
        const oldPath = `${currentUser.id}/avatar`;
        await supabase.storage.from('profile-avatars').remove([oldPath]);
    }

    const ext = file.name.split('.').pop().toLowerCase();
    const path = `${currentUser.id}/avatar.${ext}`;

    const { error: upErr } = await supabase.storage
        .from('profile-avatars')
        .upload(path, file, { upsert: true, contentType: file.type });

    if (upErr) { showToast('Upload failed: ' + upErr.message, 'error'); return; }

    // Create a long-lived signed URL (10 years)
    const { data: signed } = await supabase.storage
        .from('profile-avatars')
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);

    if (!signed) { showToast('Could not get image URL.', 'error'); return; }

    const url = signed.signedUrl;

    // Save to profiles table
    const { error: dbErr } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', currentUser.id);

    if (dbErr) { showToast('Saved file but failed to update profile: ' + dbErr.message, 'error'); return; }

    // Update local state
    currentProfile.avatar_url = url;

    // Refresh profile page avatar
    const avText = document.getElementById('prof-avatar-display');
    const avImg = document.getElementById('prof-avatar-img');
    if (avText) avText.style.display = 'none';
    if (avImg) { avImg.src = url; avImg.style.display = 'block'; }

    // Update topbar avatar chip
    updateTopbarAvatar(url);

    // Reset input
    input.value = '';
    showToast('Profile photo updated!');
}

/* Update the topbar chip with either a photo or initials */
function updateTopbarAvatar(url) {
    const chipAv = document.getElementById('user-avatar');
    if (!chipAv) return;
    if (url) {
        chipAv.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;" alt="avatar">`;
        chipAv.style.padding = '0';
    } else {
        const name = currentProfile?.full_name || 'S';
        chipAv.innerHTML = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
        chipAv.style.padding = '';
    }
}



/* ──────────────────────────────────
   PROFILE — EDIT TOGGLE
   ────────────────────────────────── */
function toggleProfileEdit() {
    document.getElementById('prof-view-mode').classList.add('hidden');
    document.getElementById('prof-edit-mode').classList.remove('hidden');
    document.getElementById('prof-edit-btn').style.display = 'none';
}

function cancelProfileEdit() {
    document.getElementById('prof-edit-mode').classList.add('hidden');
    document.getElementById('prof-view-mode').classList.remove('hidden');
    document.getElementById('prof-edit-btn').style.display = '';
}

/* ──────────────────────────────────
   PROFILE — SAVE INFO
   ────────────────────────────────── */
async function saveProfile() {
    const name = document.getElementById('prof-edit-name').value.trim();
    const studno = document.getElementById('prof-edit-studno').value.trim();
    const year = document.getElementById('prof-edit-year').value;

    if (!name) { showToast('Full name is required.', 'error'); return; }
    if (studno && !/^\d{8}$/.test(studno)) { showToast('Student number must be exactly 8 digits.', 'error'); return; }

    const { error } = await supabase
        .from('profiles')
        .update({ full_name: name, student_no: studno || null, year_level: year || null })
        .eq('id', currentUser.id);

    if (error) { showToast('Failed to save: ' + error.message, 'error'); return; }

    // Refresh local profile
    currentProfile.full_name = name;
    currentProfile.student_no = studno;
    currentProfile.year_level = year;

    populateUserUI();
    await loadProfile();
    cancelProfileEdit();
    showToast('Profile updated successfully!');
}

/* ──────────────────────────────────
   PROFILE — CHANGE PASSWORD
   ────────────────────────────────── */
async function changePassword() {
    const newPass = document.getElementById('prof-new-pass').value;
    const confirm = document.getElementById('prof-confirm-pass').value;

    if (!newPass || !confirm) { showToast('Please fill in both password fields.', 'error'); return; }
    if (newPass !== confirm) { showToast('Passwords do not match.', 'error'); return; }
    if (newPass.length < 8) { showToast('Password must be at least 8 characters.', 'error'); return; }

    const { error } = await supabase.auth.updateUser({ password: newPass });

    if (error) { showToast('Failed to update password: ' + error.message, 'error'); return; }

    document.getElementById('prof-new-pass').value = '';
    document.getElementById('prof-confirm-pass').value = '';
    showToast('Password updated successfully!');
}

/* ──────────────────────────────────
   PROFILE — PASSWORD EYE TOGGLE
   ────────────────────────────────── */
function togglePwField(id, btn) {
    const input = document.getElementById(id);
    if (!input) return;
    if (input.type === 'password') { input.type = 'text'; btn.textContent = '🙈'; }
    else { input.type = 'password'; btn.textContent = '👁'; }
}



/* ──────────────────────────────────
   3. AUTH — LOGOUT
   ────────────────────────────────── */
async function doLogout() {
    await supabase.auth.signOut();
    window.location.href = 'index.html';
}

/* ──────────────────────────────────
   4. FORM HELPERS
   ────────────────────────────────── */
function updateCharCount() {
    const ta = document.getElementById('cr-desc');
    const counter = document.getElementById('char-count');
    if (!ta || !counter) return;
    const len = ta.value.length;
    counter.textContent = len + ' / 1000';
    counter.className = 'char-counter' + (len >= 950 ? ' warn' : '') + (len >= 1000 ? ' over' : '');
}

function updateEditCharCount() {
    const ta = document.getElementById('edit-desc');
    const counter = document.getElementById('edit-char-count');
    if (!ta || !counter) return;
    const len = ta.value.length;
    counter.textContent = len + ' / 1000';
}

function showFiles(input) {
    const list = document.getElementById('file-list');
    if (!list) return;
    list.innerHTML = '';
    const maxSize = 10 * 1024 * 1024;
    for (const file of input.files) {
        if (file.size > maxSize) {
            showToast(file.name + ' exceeds 10MB limit.', 'error');
            continue;
        }
        const item = document.createElement('div');
        item.style.cssText = 'display:flex;align-items:center;background:var(--surface2);border-radius:8px;padding:8px 12px;margin-top:8px;gap:8px';
        if (file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = URL.createObjectURL(file);
            img.style.cssText = 'width:60px;height:60px;object-fit:cover;border-radius:6px;margin-right:10px;flex-shrink:0';
            item.appendChild(img);
        } else {
            const ico = document.createElement('span');
            ico.textContent = '📄 ';
            item.appendChild(ico);
        }
        const info = document.createElement('span');
        info.style.flex = '1';
        info.textContent = file.name + ' (' + (file.size / 1024).toFixed(1) + ' KB)';
        item.appendChild(info);
        list.appendChild(item);
    }
}

/* ──────────────────────────────────
   5. TABS — CREATE REQUEST
   ────────────────────────────────── */
function setTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    const btn = document.getElementById('tab-' + tab);
    if (btn) btn.classList.add('active');

    const apptFields = document.getElementById('appt-fields');
    const apptMode = document.getElementById('appt-mode-group');
    if (apptFields) apptFields.style.display = tab === 'appointment' ? 'block' : 'none';
    if (apptMode) apptMode.style.display = tab === 'appointment' ? 'block' : 'none';
}

/* ──────────────────────────────────
   6. DASHBOARD
   ────────────────────────────────── */
async function loadDashboard() {
    if (!currentUser) return;

    const { data: requests } = await supabase
        .from('requests')
        .select('id, status, type, subject, category, created_at')
        .eq('student_id', currentUser.id)
        .order('created_at', { ascending: false });

    const allReqs = requests || [];
    const counts = { Pending: 0, 'In Progress': 0, Resolved: 0, Rejected: 0 };
    allReqs.forEach(r => { if (counts[r.status] !== undefined) counts[r.status]++; });

    const statEls = document.querySelectorAll('.stats-grid .stat-card');
    const statKeys = ['Pending', 'In Progress', 'Resolved', 'Rejected'];
    statEls.forEach((el, i) => {
        const numEl = el.querySelector('.s-num');
        if (numEl) numEl.textContent = counts[statKeys[i]] || 0;
    });

    const recentList = document.querySelector('.recent-list');
    if (recentList) {
        const recent = allReqs.slice(0, 4);
        if (recent.length === 0) {
            recentList.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text3)">No requests yet.</div>';
        } else {
            recentList.innerHTML = recent.map(r => {
                const icon = r.type === 'Concern' ? '🚨' : r.type === 'Appointment' ? '📅' : '💬';
                const badgeClass = 'badge badge-' + statusToBadge(r.status);
                const date = new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                return `<div class="recent-item" style="cursor:pointer" onclick="showDetails(${r.id})">
                    <div class="ri-type-icon">${icon}</div>
                    <div class="ri-info">
                        <div class="ri-subject">${escHtml(r.subject)}</div>
                        <div class="ri-meta">${r.type} · ${r.category} · ${date}</div>
                    </div>
                    <span class="${badgeClass}">${r.status}</span>
                </div>`;
            }).join('');
        }
    }

    await loadAnnouncements();
}

async function loadAnnouncements() {
    const container = document.getElementById('dashboard-announcements');
    if (!container) return;

    const { data, error } = await supabase
        .from('announcements')
        .select('id, title, content, is_pinned, created_at')
        .eq('is_published', true)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(5);

    if (error) {
        container.innerHTML = '<div class="announcement-empty">Announcements are unavailable right now.</div>';
        return;
    }

    const announcements = data || [];
    if (announcements.length === 0) {
        container.innerHTML = '<div class="announcement-empty">No announcements have been posted yet.</div>';
        return;
    }

    container.innerHTML = announcements.map(item => {
        const date = new Date(item.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        });
        const preview = item.content.length > 220 ? item.content.slice(0, 220).trim() + '…' : item.content;
        return `<article class="announcement-item${item.is_pinned ? ' pinned' : ''}">
            <div class="announcement-meta">
                <span class="announcement-date">${date}</span>
                ${item.is_pinned ? '<span class="announcement-pin">Pinned</span>' : ''}
            </div>
            <h3>${escHtml(item.title)}</h3>
            <p>${escHtml(preview)}</p>
        </article>`;
    }).join('');
}

/* ──────────────────────────────────
   7. REQUESTS LIST
   ────────────────────────────────── */
async function loadRequests() {
    if (!currentUser) return;

    let query = supabase
        .from('requests')
        .select('*')
        .eq('student_id', currentUser.id);

    const statusFilter = document.getElementById('filter-status');
    if (statusFilter && statusFilter.value) query = query.eq('status', statusFilter.value);

    const typeFilter = document.getElementById('filter-type');
    if (typeFilter && typeFilter.value) query = query.eq('type', typeFilter.value);

    const sortFilter = document.getElementById('filter-sort');
    const asc = sortFilter && sortFilter.value === 'oldest';
    query = query.order('created_at', { ascending: asc });

    const { data: requests } = await query;
    const allReqs = requests || [];

    const searchInput = document.getElementById('search-req');
    const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
    const filtered = searchTerm
        ? allReqs.filter(r => r.subject.toLowerCase().includes(searchTerm) || r.description.toLowerCase().includes(searchTerm))
        : allReqs;

    renderRequestsTable(filtered);
}

function filterRequests() {
    loadRequests();
}

function renderRequestsTable(requests) {
    const body = document.getElementById('requests-body');
    if (!body) return;

    if (requests.length === 0) {
        body.innerHTML = `<div class="empty-state">
            <div class="empty-icon">📋</div>
            <h3>No requests found</h3>
            <p>No requests match your filters, or you haven't created any yet.</p>
            <button class="btn btn-primary" onclick="showAppPage('create')">+ Create Request</button>
        </div>`;
        return;
    }

    body.innerHTML = requests.map((r, i) => {
        const icon = r.type === 'Concern' ? '🚨' : r.type === 'Appointment' ? '📅' : '💬';
        const badgeClass = 'badge badge-' + statusToBadge(r.status);
        const created = new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const updated = new Date(r.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const isPending = r.status === 'Pending';

        return `<div class="table-row">
            <div>${i + 1}</div>
            <div class="type-cell"><span class="type-icon">${icon}</span> ${r.type}</div>
            <div style="cursor:pointer;color:var(--accent)" onclick="showDetails(${r.id})">${escHtml(r.subject)}</div>
            <div><span class="${badgeClass}">${r.status}</span></div>
            <div style="font-size:12px;color:var(--text3)">${created}</div>
            <div style="font-size:12px;color:var(--text3)">${updated}</div>
            <div class="actions-cell">
                <button class="btn btn-ghost btn-sm" onclick="showDetails(${r.id})">View</button>
                ${isPending ? `<button class="btn btn-ghost btn-sm" onclick="editRequest(${r.id})">Edit</button>
                <button class="btn btn-ghost btn-sm" style="color:var(--red)" onclick="openDeleteModal(${r.id})">Delete</button>` : ''}
            </div>
        </div>`;
    }).join('');
}

/* ──────────────────────────────────
   8. CREATE REQUEST
   ────────────────────────────────── */
async function submitRequest() {
    const subject = document.getElementById('cr-subject').value.trim();
    const category = document.getElementById('cr-category').value;
    const desc = document.getElementById('cr-desc').value.trim();

    if (!subject || !category || !desc) {
        showToast('Please fill in all required fields.', 'error');
        return;
    }

    const typeMap = { concern: 'Concern', appointment: 'Appointment', inquiry: 'Inquiry' };
    const requestData = {
        student_id: currentUser.id,
        type: typeMap[currentTab],
        subject,
        description: desc,
        category,
        status: 'Pending',
        attachments: []
    };

    if (currentTab === 'appointment') {
        requestData.preferred_date = document.getElementById('cr-date').value || null;
        requestData.preferred_time = document.getElementById('cr-time').value || null;
        requestData.mode = document.getElementById('cr-mode').value || null;
    }

    const submitBtn = document.querySelector('#app-create .btn-primary');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Submitting…'; }

    const { data, error } = await supabase.from('requests').insert([requestData]).select().single();

    if (error) {
        showToast('Failed to submit: ' + error.message, 'error');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Request →'; }
        return;
    }

    // Upload attachments
    const fileInput = document.getElementById('file-input');
    const files = fileInput ? fileInput.files : [];
    const uploadedUrls = [];

    if (files.length > 0) {
        showToast('Uploading ' + files.length + ' file(s)…');
        for (const file of files) {
            const path = `${currentUser.id}/${data.id}/${Date.now()}_${file.name.replace(/\s/g, '_')}`;
            const { data: uploadData, error: upErr } = await supabase.storage
                .from('request-attachments')
                .upload(path, file, { upsert: false });

            if (upErr) { showToast('Could not upload ' + file.name + ': ' + upErr.message, 'error'); continue; }

            const { data: signedData } = await supabase.storage
                .from('request-attachments')
                .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);

            if (signedData) uploadedUrls.push({ name: file.name, url: signedData.signedUrl, path, type: file.type });
        }

        if (uploadedUrls.length > 0) {
            await supabase.from('requests').update({ attachments: uploadedUrls }).eq('id', data.id);
        }
    }

    await supabase.from('request_timeline').insert([{
        request_id: data.id,
        action: 'Request submitted',
        performed_by: currentUser.id,
        note: 'Student submitted a new ' + typeMap[currentTab].toLowerCase() +
            (uploadedUrls.length > 0 ? ' with ' + uploadedUrls.length + ' attachment(s).' : '.')
    }]);

    document.getElementById('cr-subject').value = '';
    document.getElementById('cr-category').value = '';
    document.getElementById('cr-desc').value = '';
    if (fileInput) fileInput.value = '';
    const fileList = document.getElementById('file-list');
    if (fileList) fileList.innerHTML = '';
    updateCharCount();
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Request →'; }

    showToast('Request submitted' + (uploadedUrls.length > 0 ? ' with ' + uploadedUrls.length + ' attachment(s)!' : ' successfully!'));
    showAppPage('requests');
}

/* ──────────────────────────────────
   9. REQUEST DETAILS
   ────────────────────────────────── */
async function showDetails(id) {
    currentDetailId = id;
    showAppPage('details');

    const { data: req } = await supabase.from('requests').select('*').eq('id', id).single();

    if (!req) { showToast('Request not found.', 'error'); showAppPage('requests'); return; }

    const setText = (elId, val) => {
        const el = document.getElementById(elId);
        if (el) el.textContent = val || '';
    };

    setText('det-subject-title', req.subject);
    setText('det-subject-crumb', req.subject);
    setText('det-type', req.type);
    setText('det-type-label', req.type);
    setText('det-category', req.category);
    setText('det-status', req.status);
    setText('det-created', new Date(req.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    setText('det-updated', new Date(req.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    setText('det-desc', req.description);

    const badge = document.getElementById('det-status-badge');
    if (badge) { badge.className = 'badge badge-' + statusToBadge(req.status); badge.textContent = req.status; }

    const noteCard = document.getElementById('det-admin-note-card');
    const noteEl = document.getElementById('det-admin-note');
    if (req.admin_note) {
        if (noteCard) noteCard.style.display = 'block';
        if (noteEl) noteEl.textContent = req.admin_note;
    } else {
        if (noteCard) noteCard.style.display = 'none';
    }

    const actionsEl = document.getElementById('det-actions');
    if (actionsEl) {
        if (req.status === 'Pending') {
            actionsEl.innerHTML = `
                <button class="btn btn-secondary" onclick="editRequest(${req.id})">✏️ Edit Request</button>
                <button class="btn btn-danger" onclick="openDeleteModal(${req.id})">🗑 Delete Request</button>`;
        } else {
            actionsEl.innerHTML = `
                <div class="tooltip-wrap">
                    <button class="btn btn-secondary" disabled>✏️ Edit Request</button>
                    <span class="tooltip">Request can't be edited once processed.</span>
                </div>
                <div class="tooltip-wrap">
                    <button class="btn btn-danger" disabled>🗑 Delete Request</button>
                    <span class="tooltip">Request can't be deleted once processed.</span>
                </div>`;
        }
    }

    const attContainer = document.getElementById('det-attachments');
    const attList = req.attachments || [];
    if (attContainer) {
        if (attList.length === 0) {
            attContainer.innerHTML = '<span style="color:var(--text3);font-size:13px">No attachments.</span>';
        } else {
            attContainer.innerHTML = attList.map(att => {
                const isImage = att.type && att.type.startsWith('image/');
                return isImage
                    ? `<a href="${att.url}" target="_blank" title="${escHtml(att.name)}"><img src="${att.url}" style="width:80px;height:80px;object-fit:cover;border-radius:8px;border:1px solid var(--border)" alt="${escHtml(att.name)}"></a>`
                    : `<a href="${att.url}" target="_blank" class="btn btn-ghost btn-sm" style="gap:6px">📄 ${escHtml(att.name)}</a>`;
            }).join('');
        }
    }

    const { data: timeline } = await supabase
        .from('request_timeline')
        .select('*')
        .eq('request_id', id)
        .order('created_at', { ascending: true });

    renderTimeline(timeline || [], req.status);
}

function renderTimeline(items, currentStatus) {
    const container = document.getElementById('det-timeline');
    if (!container) return;

    if (items.length === 0) {
        container.innerHTML = '<div style="color:var(--text3);font-size:13px">No timeline entries yet.</div>';
        return;
    }

    container.innerHTML = items.map((item, i) => {
        const isLast = i === items.length - 1;
        const date = new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        let dotClass = 'tl-dot done';
        if (isLast && currentStatus === 'Rejected') dotClass = 'tl-dot rejected';
        else if (isLast) dotClass = 'tl-dot active';

        return `<div class="tl-item">
            <div class="tl-left">
                <div class="${dotClass}"></div>
                ${!isLast ? '<div class="tl-line done"></div>' : ''}
            </div>
            <div class="tl-right">
                <div class="tl-label">${escHtml(item.action)}</div>
                <div class="tl-date">${date}</div>
                ${item.note ? `<div style="font-size:12px;color:var(--text3);margin-top:4px">${escHtml(item.note)}</div>` : ''}
            </div>
        </div>`;
    }).join('');
}

/* ──────────────────────────────────
   10. EDIT REQUEST
   ────────────────────────────────── */
async function editRequest(id) {
    currentDetailId = id;
    showAppPage('edit');

    const { data: req } = await supabase.from('requests').select('*').eq('id', id).single();

    if (!req || req.status !== 'Pending') {
        showToast('This request can no longer be edited.', 'error');
        showAppPage('requests');
        return;
    }

    document.getElementById('edit-subject').value = req.subject;
    document.getElementById('edit-category').value = req.category;
    document.getElementById('edit-desc').value = req.description;
    updateEditCharCount();
}

async function saveEdit() {
    const subject = document.getElementById('edit-subject').value.trim();
    const category = document.getElementById('edit-category').value;
    const desc = document.getElementById('edit-desc').value.trim();

    if (!subject || !category || !desc) {
        showToast('Please fill in all required fields.', 'error');
        return;
    }

    const { data: check } = await supabase.from('requests').select('status').eq('id', currentDetailId).single();

    if (!check || check.status !== 'Pending') {
        showToast('This request is no longer pending and cannot be edited.', 'error');
        showAppPage('requests');
        return;
    }

    const { error } = await supabase.from('requests').update({ subject, category, description: desc }).eq('id', currentDetailId);

    if (error) { showToast('Failed to update: ' + error.message, 'error'); return; }

    await supabase.from('request_timeline').insert([{
        request_id: currentDetailId,
        action: 'Request edited',
        performed_by: currentUser.id,
        note: 'Student updated the request details.'
    }]);

    showToast('Request updated successfully!');
    showDetails(currentDetailId);
}

/* ──────────────────────────────────
   11. DELETE REQUEST
   ────────────────────────────────── */
let deleteTargetId = null;

function openDeleteModal(id) {
    deleteTargetId = id;
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.remove('hidden');
    const input = document.getElementById('delete-confirm-input');
    if (input) input.value = '';
    const btn = document.getElementById('confirm-delete-btn');
    if (btn) btn.disabled = true;
}

function closeDeleteModal() {
    const modal = document.getElementById('delete-modal');
    if (modal) modal.classList.add('hidden');
    deleteTargetId = null;
}

function checkDeleteConfirm() {
    const input = document.getElementById('delete-confirm-input');
    const btn = document.getElementById('confirm-delete-btn');
    if (btn) btn.disabled = !(input && input.value === 'DELETE');
}

async function confirmDelete() {
    if (!deleteTargetId) return;

    const { error } = await supabase.from('requests').delete().eq('id', deleteTargetId);

    if (error) {
        showToast('Failed to delete: ' + error.message, 'error');
    } else {
        showToast('Request deleted successfully.');
    }

    closeDeleteModal();
    showAppPage('requests');
}

/* ──────────────────────────────────
   12. NOTIFICATIONS
   ────────────────────────────────── */
async function loadNotifications() {
    if (!currentUser) return;

    const { data: notifs } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false })
        .limit(10);

    const panel = document.getElementById('notif-panel');
    if (!panel) return;

    panel.querySelectorAll('.notif-item').forEach(item => item.remove());

    const list = notifs || [];
    if (list.length === 0) {
        panel.innerHTML += '<div class="notif-item" style="color:var(--text3);font-size:13px;text-align:center">No notifications</div>';
    } else {
        list.forEach(n => {
            const div = document.createElement('div');
            div.className = 'notif-item' + (n.is_read ? '' : ' unread');
            div.innerHTML = `<p>${escHtml(n.message)}</p><div class="notif-time">${timeAgo(new Date(n.created_at))}</div>`;
            if (n.request_id) {
                div.style.cursor = 'pointer';
                div.onclick = () => { toggleNotif(); showDetails(n.request_id); };
            }
            panel.appendChild(div);
        });
    }

    const dot = document.querySelector('.notif-dot');
    const hasUnread = list.some(n => !n.is_read);
    if (dot) dot.style.display = hasUnread ? 'block' : 'none';
}

function toggleNotif() {
    const panel = document.getElementById('notif-panel');
    if (panel) panel.classList.toggle('hidden');
    const dropdown = document.getElementById('profile-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
}

function toggleProfile() {
    const dropdown = document.getElementById('profile-dropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
    const panel = document.getElementById('notif-panel');
    if (panel) panel.classList.add('hidden');
}

/* ──────────────────────────────────
   13. TOAST
   ────────────────────────────────── */
function showToast(msg, type) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = (type === 'error' ? '⚠ ' : '✓ ') + msg;
    toast.style.borderColor = type === 'error' ? 'var(--red)' : 'var(--green)';
    toast.style.transform = 'translateY(0)';
    setTimeout(() => { toast.style.transform = 'translateY(80px)'; }, 3000);
}

/* ──────────────────────────────────
   14. UTILITIES
   ────────────────────────────────── */
function statusToBadge(status) {
    const map = { 'Pending': 'pending', 'In Progress': 'progress', 'Resolved': 'resolved', 'Rejected': 'rejected' };
    return map[status] || 'pending';
}

function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
}

function timeAgo(date) {
    const secs = Math.floor((Date.now() - date.getTime()) / 1000);
    if (secs < 60) return 'Just now';
    if (secs < 3600) return Math.floor(secs / 60) + ' min ago';
    if (secs < 86400) return Math.floor(secs / 3600) + ' hours ago';
    if (secs < 604800) return Math.floor(secs / 86400) + ' days ago';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Close dropdowns on outside click
document.addEventListener('click', (e) => {
    if (!e.target.closest('#profile-trigger') && !e.target.closest('.profile-dropdown')) {
        const d = document.getElementById('profile-dropdown');
        if (d) d.classList.add('hidden');
    }
    if (!e.target.closest('#notif-trigger') && !e.target.closest('.notif-panel')) {
        const n = document.getElementById('notif-panel');
        if (n) n.classList.add('hidden');
    }
});

/* ──────────────────────────────────
   15. INIT
   ────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    checkSession();
});
