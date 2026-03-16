/* ══════════════════════════════════════════════════════
   StudentHub — Student SPA Logic  (Supabase-backed)
   ══════════════════════════════════════════════════════ */

let currentUser = null;
let currentProfile = null;
let currentDetailId = null;
let currentTab = 'concern';

/* ──────────────────────────────────
   1. PAGE NAVIGATION
   ────────────────────────────────── */
function showPage(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const el = document.getElementById(page);
    if (el) el.classList.add('active');
    if (page === 'app') loadDashboard();
}

function showAppPage(name) {
    document.querySelectorAll('.app-section').forEach(s => {
        s.classList.add('hidden');
    });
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
        edit: 'Edit Request'
    };
    const topTitle = document.getElementById('topbar-page-name');
    if (topTitle) topTitle.textContent = titles[name] || 'Dashboard';

    if (name === 'dashboard') loadDashboard();
    if (name === 'requests') loadRequests();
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
            showPage('app');
            return;
        }
    }
    showPage('landing');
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
   3. AUTH — LOGIN
   ────────────────────────────────── */
async function doLogin() {
    const id = document.getElementById('login-id').value.trim();
    const pass = document.getElementById('login-pass').value;
    const errorBanner = document.getElementById('login-error');
    errorBanner.classList.add('hidden');

    if (!id || !pass) {
        errorBanner.textContent = '⚠ Please fill in all fields.';
        errorBanner.classList.remove('hidden');
        return;
    }

    let email = id;

    // If it looks like a student number, look up the email
    if (/^\d{8}$/.test(id)) {
        const { data: profile } = await supabase
            .from('profiles')
            .select('email')
            .eq('student_no', id)
            .single();
        if (!profile) {
            errorBanner.textContent = '⚠ Student number not found.';
            errorBanner.classList.remove('hidden');
            return;
        }
        email = profile.email;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
        email: email,
        password: pass
    });

    if (error) {
        errorBanner.textContent = '⚠ Invalid credentials. Please check your email or student number and password.';
        errorBanner.classList.remove('hidden');
        return;
    }

    currentUser = data.user;
    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .single();

    if (profile && profile.role === 'student') {
        currentProfile = profile;
        populateUserUI();
        showPage('app');
    } else {
        errorBanner.textContent = '⚠ This is the student portal. Please use the admin login.';
        errorBanner.classList.remove('hidden');
        await supabase.auth.signOut();
    }
}

/* ──────────────────────────────────
   4. AUTH — REGISTER
   ────────────────────────────────── */
async function doRegister() {
    const studno = document.getElementById('reg-studno').value.trim();
    const year = document.getElementById('reg-year').value;
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const pass = document.getElementById('reg-pass').value;
    const confirm = document.getElementById('reg-confirm').value;

    if (!studno || !year || !name || !email || !pass || !confirm) {
        alert('Please fill in all fields.'); return;
    }
    if (!/^\d{8}$/.test(studno)) {
        alert('Student number must be exactly 8 digits.'); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        alert('Please enter a valid email address.'); return;
    }
    if (pass !== confirm) {
        alert('Passwords do not match.'); return;
    }
    if (pass.length < 8) {
        alert('Password must be at least 8 characters long.'); return;
    }

    const { data, error } = await supabase.auth.signUp({
        email: email,
        password: pass,
        options: {
            data: {
                full_name: name,
                student_no: studno,
                year_level: year,
                role: 'student'
            }
        }
    });

    if (error) {
        alert('Registration failed: ' + error.message);
        return;
    }

    // Show success
    const formWrap = document.getElementById('reg-form-wrap');
    const successScreen = document.getElementById('reg-success');
    if (formWrap) formWrap.classList.add('hidden');
    if (successScreen) successScreen.classList.remove('hidden');
}

/* ──────────────────────────────────
   5. AUTH — LOGOUT
   ────────────────────────────────── */
async function doLogout() {
    await supabase.auth.signOut();
    currentUser = null;
    currentProfile = null;
    showPage('landing');
}

/* ──────────────────────────────────
   6. FORM HELPERS
   ────────────────────────────────── */
function togglePw(id, btn) {
    const input = document.getElementById(id);
    if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = '🙈';
    } else {
        input.type = 'password';
        btn.textContent = '👁';
    }
}

function validateStudNo() {
    const input = document.getElementById('reg-studno');
    const err = document.getElementById('err-studno');
    if (input.value && !/^\d{8}$/.test(input.value)) {
        input.classList.add('error');
        err.classList.remove('hidden');
    } else {
        input.classList.remove('error');
        err.classList.add('hidden');
    }
}

function validateEmail() {
    const input = document.getElementById('reg-email');
    const err = document.getElementById('err-email');
    if (input.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value)) {
        input.classList.add('error');
        err.classList.remove('hidden');
    } else {
        input.classList.remove('error');
        err.classList.add('hidden');
    }
}

function checkStrength() {
    const val = document.getElementById('reg-pass').value;
    const bar = document.getElementById('strength-bar');
    const label = document.getElementById('strength-label');
    let score = 0;
    if (val.length >= 8) score++;
    if (/[A-Z]/.test(val)) score++;
    if (/[0-9]/.test(val)) score++;
    if (/[^A-Za-z0-9]/.test(val)) score++;
    bar.className = 'strength-bar str-' + score;
    const labels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'];
    const colors = ['var(--text3)', 'var(--red)', 'var(--orange)', 'var(--yellow)', 'var(--green)'];
    label.textContent = labels[score];
    label.style.color = colors[score];
}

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
    const maxSize = 10 * 1024 * 1024; // 10MB
    for (const file of input.files) {
        if (file.size > maxSize) {
            showToast(file.name + ' exceeds 10MB limit.', 'error');
            continue;
        }
        const item = document.createElement('div');
        item.className = 'att-item';
        if (file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = URL.createObjectURL(file);
            img.style.cssText = 'width:60px;height:60px;object-fit:cover;border-radius:6px;margin-right:10px;flex-shrink:0';
            item.style.display = 'flex';
            item.style.alignItems = 'center';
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
        item.style.cssText = 'display:flex;align-items:center;background:var(--surface2);border-radius:8px;padding:8px 12px;margin-top:8px;gap:8px';
        list.appendChild(item);
    }
}

/* ──────────────────────────────────
   7. TABS — CREATE REQUEST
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
   8. DASHBOARD
   ────────────────────────────────── */
async function loadDashboard() {
    if (!currentUser) return;

    // Fetch counts
    const { data: requests } = await supabase
        .from('requests')
        .select('id, status, type, subject, category, created_at')
        .eq('student_id', currentUser.id)
        .order('created_at', { ascending: false });

    const allReqs = requests || [];
    const counts = { Pending: 0, 'In Progress': 0, Resolved: 0, Rejected: 0 };
    allReqs.forEach(r => { if (counts[r.status] !== undefined) counts[r.status]++; });

    // Update stat cards
    const statEls = document.querySelectorAll('.stats-grid .stat-card');
    const statKeys = ['Pending', 'In Progress', 'Resolved', 'Rejected'];
    statEls.forEach((el, i) => {
        const numEl = el.querySelector('.s-num');
        if (numEl) numEl.textContent = counts[statKeys[i]] || 0;
    });

    // Render recent requests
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
}

/* ──────────────────────────────────
   9. REQUESTS LIST
   ────────────────────────────────── */
async function loadRequests() {
    if (!currentUser) return;

    let query = supabase
        .from('requests')
        .select('*')
        .eq('student_id', currentUser.id);

    // Status filter
    const statusFilter = document.getElementById('filter-status');
    if (statusFilter && statusFilter.value) {
        query = query.eq('status', statusFilter.value);
    }

    // Type filter
    const typeFilter = document.getElementById('filter-type');
    if (typeFilter && typeFilter.value) {
        query = query.eq('type', typeFilter.value);
    }

    // Sort
    const sortFilter = document.getElementById('filter-sort');
    const asc = sortFilter && sortFilter.value === 'oldest';
    query = query.order('created_at', { ascending: asc });

    const { data: requests } = await query;
    const allReqs = requests || [];

    // Search filter (client-side)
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
   10. CREATE REQUEST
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

    // Appointment-specific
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

    // Upload attachments to Supabase Storage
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

            if (upErr) {
                console.error('Upload error:', upErr);
                showToast('Could not upload ' + file.name + ': ' + upErr.message, 'error');
                continue;
            }

            // Get a signed URL valid for 10 years
            const { data: signedData } = await supabase.storage
                .from('request-attachments')
                .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);

            if (signedData) {
                uploadedUrls.push({ name: file.name, url: signedData.signedUrl, path, type: file.type });
            }
        }

        // Update request with attachment URLs
        if (uploadedUrls.length > 0) {
            await supabase.from('requests').update({ attachments: uploadedUrls }).eq('id', data.id);
        }
    }

    // Add timeline entry
    await supabase.from('request_timeline').insert([{
        request_id: data.id,
        action: 'Request submitted',
        performed_by: currentUser.id,
        note: 'Student submitted a new ' + typeMap[currentTab].toLowerCase() +
            (uploadedUrls.length > 0 ? ' with ' + uploadedUrls.length + ' attachment(s).' : '.')
    }]);

    // Clear form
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
   11. REQUEST DETAILS
   ────────────────────────────────── */
async function showDetails(id) {
    currentDetailId = id;
    showAppPage('details');

    const { data: req } = await supabase
        .from('requests')
        .select('*')
        .eq('id', id)
        .single();

    if (!req) {
        showToast('Request not found.', 'error');
        showAppPage('requests');
        return;
    }

    // Populate details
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

    // Status badge
    const badge = document.getElementById('det-status-badge');
    if (badge) {
        badge.className = 'badge badge-' + statusToBadge(req.status);
        badge.textContent = req.status;
    }

    // Admin note
    const noteCard = document.getElementById('det-admin-note-card');
    const noteEl = document.getElementById('det-admin-note');
    if (req.admin_note) {
        if (noteCard) noteCard.style.display = 'block';
        if (noteEl) noteEl.textContent = req.admin_note;
    } else {
        if (noteCard) noteCard.style.display = 'none';
    }

    // Actions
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

    // Attachments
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

    // Load timeline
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
   12. EDIT REQUEST
   ────────────────────────────────── */
async function editRequest(id) {
    currentDetailId = id;
    showAppPage('edit');

    const { data: req } = await supabase
        .from('requests')
        .select('*')
        .eq('id', id)
        .single();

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

    // Re-check status
    const { data: check } = await supabase
        .from('requests')
        .select('status')
        .eq('id', currentDetailId)
        .single();

    if (!check || check.status !== 'Pending') {
        showToast('This request is no longer pending and cannot be edited.', 'error');
        showAppPage('requests');
        return;
    }

    const { error } = await supabase
        .from('requests')
        .update({ subject, category, description: desc })
        .eq('id', currentDetailId);

    if (error) {
        showToast('Failed to update: ' + error.message, 'error');
        return;
    }

    // Timeline entry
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
   13. DELETE REQUEST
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

    const { error } = await supabase
        .from('requests')
        .delete()
        .eq('id', deleteTargetId);

    if (error) {
        showToast('Failed to delete: ' + error.message, 'error');
    } else {
        showToast('Request deleted successfully.');
    }

    closeDeleteModal();
    showAppPage('requests');
}

/* ──────────────────────────────────
   14. NOTIFICATIONS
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

    const items = panel.querySelectorAll('.notif-item');
    items.forEach(item => item.remove());

    const list = notifs || [];
    if (list.length === 0) {
        panel.innerHTML += '<div class="notif-item" style="color:var(--text3);font-size:13px;text-align:center">No notifications</div>';
    } else {
        list.forEach(n => {
            const div = document.createElement('div');
            div.className = 'notif-item' + (n.is_read ? '' : ' unread');
            const time = timeAgo(new Date(n.created_at));
            div.innerHTML = `<p>${escHtml(n.message)}</p><div class="notif-time">${time}</div>`;
            if (n.request_id) {
                div.style.cursor = 'pointer';
                div.onclick = () => { toggleNotif(); showDetails(n.request_id); };
            }
            panel.appendChild(div);
        });
    }

    // Update dot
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
   15. TOAST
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
   16. UTILITIES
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
   17. INIT
   ────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    checkSession();
});