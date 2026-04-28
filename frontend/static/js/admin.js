let allCandidates = [];
let currentFilter = '';
let currentCandidateId = null;

// ─── Init ─────────────────────────────────────────────────────────────────────

window.addEventListener('DOMContentLoaded', () => {
  checkAuth();
});

async function checkAuth() {
  try {
    const res = await fetch('/api/admin/check');
    const data = await res.json();
    if (data.authenticated) {
      showDashboard();
    }
  } catch {}
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

async function doLogin() {
  const username = document.getElementById('login-user').value;
  const password = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      credentials: 'include'
    });
    const data = await res.json();
    if (data.success) {
      showDashboard();
    } else {
      errEl.classList.remove('hidden');
    }
  } catch {
    errEl.classList.remove('hidden');
  }
}

document.getElementById('login-pass').addEventListener('keydown', e => {
  if (e.key === 'Enter') doLogin();
});

async function doLogout() {
  await fetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
  document.getElementById('admin-layout').classList.add('hidden');
  document.getElementById('login-modal').classList.remove('hidden');
}

function showDashboard() {
  document.getElementById('login-modal').classList.add('hidden');
  document.getElementById('admin-layout').classList.remove('hidden');
  loadData();
}

// ─── Data Loading ─────────────────────────────────────────────────────────────

async function loadData() {
  await Promise.all([loadStats(), loadCandidates(), loadRecentActivity()]);
}

async function loadStats() {
  try {
    const res = await fetch('/api/stats', { credentials: 'include' });
    const d = await res.json();
    document.getElementById('stat-total').textContent = d.total;
    document.getElementById('stat-short').textContent = d.shortlisted;
    document.getElementById('stat-rej').textContent = d.rejected;
    document.getElementById('stat-pend').textContent = d.pending;
    document.getElementById('stat-avg').textContent = d.avg_score + '%';
    updateDonut(d.shortlisted, d.rejected, d.pending);
  } catch {}
}

function updateDonut(s, r, p) {
  const total = s + r + p || 1;
  const circ = 2 * Math.PI * 45;
  const sArc = (s / total) * circ;
  const rArc = (r / total) * circ;
  const pArc = (p / total) * circ;

  const shortEl = document.querySelector('.donut-short');
  const rejEl = document.querySelector('.donut-rej');
  const pendEl = document.querySelector('.donut-pend');

  shortEl.setAttribute('stroke-dasharray', `${sArc} ${circ}`);
  shortEl.setAttribute('stroke-dashoffset', '70.75');

  const sOffset = -(sArc) + 70.75;
  rejEl.setAttribute('stroke-dasharray', `${rArc} ${circ}`);
  rejEl.setAttribute('stroke-dashoffset', sOffset);

  const rOffset = sOffset - rArc;
  pendEl.setAttribute('stroke-dasharray', `${pArc} ${circ}`);
  pendEl.setAttribute('stroke-dashoffset', rOffset);
}

async function loadCandidates() {
  try {
    const res = await fetch('/api/candidates', { credentials: 'include' });
    const d = await res.json();
    allCandidates = d.candidates || [];
    renderTable(allCandidates);
  } catch {}
}

async function loadRecentActivity() {
  try {
    const res = await fetch('/api/candidates', { credentials: 'include' });
    const d = await res.json();
    const recent = (d.candidates || []).slice(0, 5);
    const el = document.getElementById('recent-list');
    if (recent.length === 0) {
      el.innerHTML = '<p style="color:var(--text2);font-size:13px">No candidates yet.</p>';
      return;
    }
    el.innerHTML = recent.map(c => `
      <div class="recent-item">
        <div class="ri-avatar">${initials(c.name)}</div>
        <div>
          <div class="ri-name">${esc(c.name)}</div>
          <div class="ri-date">${formatDate(c.uploaded_at)}</div>
        </div>
        <div class="ri-badge">${badgeHTML(c.shortlisted)}</div>
      </div>
    `).join('');
  } catch {}
}

// ─── Table Rendering ──────────────────────────────────────────────────────────

function renderTable(candidates) {
  const tbody = document.getElementById('candidates-tbody');
  if (candidates.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No candidates found.</td></tr>';
    return;
  }
  tbody.innerHTML = candidates.map(c => {
    const scoreColor = c.score >= 70 ? '#15803d' : c.score >= 40 ? '#d97706' : '#b91c1c';
    const topSkills = (c.skills || []).slice(0, 4);
    return `
      <tr>
        <td>
          <div class="td-name">${esc(c.name)}</div>
          <div class="td-email">${esc(c.email)}</div>
        </td>
        <td>
          <div class="td-skills">
            ${topSkills.map(s => `<span class="td-skill">${esc(s)}</span>`).join('')}
            ${c.skills.length > 4 ? `<span class="td-skill">+${c.skills.length - 4}</span>` : ''}
          </div>
        </td>
        <td>
          <div class="score-pill" style="color:${scoreColor}">
            <div class="score-circle" style="background:${scoreColor}"></div>
            ${c.score}%
          </div>
        </td>
        <td>${badgeHTML(c.shortlisted)}</td>
        <td style="font-size:12px;color:var(--text2)">${formatDate(c.uploaded_at)}</td>
        <td>
          <div class="action-btns">
            <button class="act-btn" onclick="openDetail(${c.id})">View</button>
            <button class="act-btn" onclick="downloadResume(${c.id})">⬇</button>
            <button class="act-btn danger" onclick="deleteCandidate(${c.id})">✕</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ─── Filtering ────────────────────────────────────────────────────────────────

function filterCandidates() {
  const q = document.getElementById('search-inp').value.toLowerCase();
  let filtered = allCandidates;
  if (currentFilter) filtered = filtered.filter(c => c.shortlisted === currentFilter);
  if (q) filtered = filtered.filter(c =>
    c.name.toLowerCase().includes(q) ||
    c.email.toLowerCase().includes(q) ||
    (c.skills || []).join(' ').toLowerCase().includes(q)
  );
  renderTable(filtered);
}

function filterByStatus(status, btn) {
  currentFilter = status;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filterCandidates();
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

async function openDetail(id) {
  currentCandidateId = id;
  try {
    const res = await fetch(`/api/candidates/${id}`, { credentials: 'include' });
    const d = await res.json();
    const c = d.candidate;

    document.getElementById('det-avatar').textContent = initials(c.name);
    document.getElementById('det-name').textContent = c.name;
    document.getElementById('det-role').textContent = c.email;
    document.getElementById('det-email').textContent = c.email || '—';
    document.getElementById('det-phone').textContent = c.phone || '—';
    document.getElementById('det-date').textContent = formatDate(c.uploaded_at);
    document.getElementById('det-score').textContent = c.score + '%';
    document.getElementById('det-notes').value = c.notes || '';

    const skillsEl = document.getElementById('det-skills');
    skillsEl.innerHTML = (c.skills || []).map(s =>
      `<span class="skill-tag" style="background:rgba(201,168,76,0.1);border:1px solid rgba(201,168,76,0.25);color:#8b6a1a">${esc(s)}</span>`
    ).join('');

    document.getElementById('det-download-btn').onclick = () => downloadResume(id);
    document.getElementById('detail-modal').classList.remove('hidden');
  } catch (e) {
    console.error(e);
  }
}

function closeDetailModal() {
  document.getElementById('detail-modal').classList.add('hidden');
  currentCandidateId = null;
}

async function setStatus(status) {
  if (!currentCandidateId) return;
  const notes = document.getElementById('det-notes').value;
  await fetch(`/api/candidates/${currentCandidateId}/shortlist`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, notes }),
    credentials: 'include'
  });
  closeDetailModal();
  loadData();
}

// ─── Actions ──────────────────────────────────────────────────────────────────

function downloadResume(id) {
  window.open(`/api/resume/download/${id}`, '_blank');
}

async function deleteCandidate(id) {
  if (!confirm('Delete this candidate? This cannot be undone.')) return;
  await fetch(`/api/candidates/${id}`, { method: 'DELETE', credentials: 'include' });
  loadData();
}

// ─── Section Navigation ───────────────────────────────────────────────────────

function showSection(name) {
  document.getElementById('section-dashboard').classList.add('hidden');
  document.getElementById('section-candidates').classList.add('hidden');
  document.getElementById(`section-${name}`).classList.remove('hidden');
  document.getElementById('section-title').textContent = name === 'dashboard' ? 'Dashboard' : 'Candidates';
  document.querySelectorAll('.sn-link').forEach(l => l.classList.remove('active'));
  event.currentTarget.classList.add('active');
}

// ─── Job Requirements ─────────────────────────────────────────────────────────

async function openJobModal() {
  document.getElementById('job-modal').classList.remove('hidden');
  try {
    const res = await fetch('/api/job-requirements', { credentials: 'include' });
    const d = await res.json();
    if (d.job) {
      document.getElementById('job-title').value = d.job.title || '';
      document.getElementById('job-keywords').value = d.job.keywords || '';
    }
  } catch {}
}

function closeJobModal() {
  document.getElementById('job-modal').classList.add('hidden');
}

async function saveJobRequirements() {
  const title = document.getElementById('job-title').value;
  const keywords = document.getElementById('job-keywords').value;
  try {
    const res = await fetch('/api/job-requirements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, keywords }),
      credentials: 'include'
    });
    const d = await res.json();
    if (d.success) {
      closeJobModal();
      loadData();
      alert(d.message);
    }
  } catch {}
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function badgeHTML(status) {
  const cls = status === 'Shortlisted' ? 'badge-short' : status === 'Rejected' ? 'badge-rej' : 'badge-pend';
  return `<span class="badge ${cls}">${status}</span>`;
}

function initials(name) {
  if (!name) return '??';
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
