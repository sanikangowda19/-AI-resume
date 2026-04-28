let currentFile = null;

// ─── Step Navigation ──────────────────────────────────────────────────────────

function goToStep2() {
  const name = document.getElementById('inp-name').value.trim();
  const email = document.getElementById('inp-email').value.trim();
  if (!name) return shake('inp-name');
  if (!email || !email.includes('@')) return shake('inp-email');

  document.getElementById('form-step-1').classList.add('hidden');
  document.getElementById('form-step-2').classList.remove('hidden');
  setStepActive(2);
}

function goToStep1() {
  document.getElementById('form-step-2').classList.add('hidden');
  document.getElementById('form-step-1').classList.remove('hidden');
  setStepActive(1);
}

function setStepActive(n) {
  for (let i = 1; i <= 3; i++) {
    const el = document.getElementById(`step-indicator-${i}`);
    el.classList.remove('active', 'done');
    if (i < n) el.classList.add('done');
    else if (i === n) el.classList.add('active');
  }
}

function shake(id) {
  const el = document.getElementById(id);
  el.style.borderColor = '#f87171';
  el.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 });
  setTimeout(() => el.style.borderColor = '', 1500);
}

// ─── File Handling ────────────────────────────────────────────────────────────

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');

dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('over'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('over'));
dropzone.addEventListener('drop', e => {
  e.preventDefault();
  dropzone.classList.remove('over');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

fileInput.addEventListener('change', e => {
  if (e.target.files[0]) handleFile(e.target.files[0]);
});

function handleFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['pdf', 'docx', 'doc'].includes(ext)) {
    alert('Please upload a PDF or DOCX file.');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    alert('File size must be under 10MB.');
    return;
  }
  currentFile = file;
  document.getElementById('file-name-display').textContent = file.name;
  document.getElementById('file-size-display').textContent = formatBytes(file.size);
  document.getElementById('dropzone').classList.add('hidden');
  document.getElementById('file-preview').classList.remove('hidden');
}

function removeFile() {
  currentFile = null;
  fileInput.value = '';
  document.getElementById('file-preview').classList.add('hidden');
  document.getElementById('dropzone').classList.remove('hidden');
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ─── Submit ───────────────────────────────────────────────────────────────────

async function submitResume() {
  if (!currentFile) {
    alert('Please select a resume file.');
    return;
  }

  const btn = document.getElementById('submit-btn');
  const txt = document.getElementById('submit-text');
  const spinner = document.getElementById('spinner');
  btn.disabled = true;
  txt.textContent = 'Analyzing...';
  spinner.classList.remove('hidden');

  const fd = new FormData();
  fd.append('resume', currentFile);
  fd.append('name', document.getElementById('inp-name').value.trim());
  fd.append('email', document.getElementById('inp-email').value.trim());
  fd.append('phone', document.getElementById('inp-phone').value.trim());

  try {
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json();
    showResult(data);
  } catch (err) {
    alert('Upload failed. Make sure the backend server is running.');
    btn.disabled = false;
    txt.textContent = 'Analyze & Submit';
    spinner.classList.add('hidden');
  }
}

function showResult(data) {
  document.getElementById('form-step-2').classList.add('hidden');
  document.getElementById('form-step-3').classList.remove('hidden');
  setStepActive(3);

  if (!data.success) {
    document.getElementById('result-icon').textContent = '✗';
    document.getElementById('result-icon').style.background = 'linear-gradient(135deg,#f87171,#b91c1c)';
    document.getElementById('result-title').textContent = 'Upload Failed';
    document.getElementById('result-message').textContent = data.message || 'Something went wrong.';
    document.getElementById('result-stats').classList.add('hidden');
    return;
  }

  const c = data.candidate;
  const score = c.score ?? 0;
  const status = c.status || 'Pending';

  document.getElementById('res-score').textContent = score + '%';
  document.getElementById('res-status').textContent = status;
  document.getElementById('res-status').style.color = status === 'Shortlisted' ? '#15803d' : status === 'Rejected' ? '#b91c1c' : '#92400e';

  const skillsEl = document.getElementById('res-skills');
  skillsEl.innerHTML = '';
  (c.skills || []).forEach(s => {
    const span = document.createElement('span');
    span.className = 'skill-tag';
    span.textContent = s;
    skillsEl.appendChild(span);
  });

  if (score >= 40) {
    document.getElementById('result-icon').textContent = '✓';
  } else {
    document.getElementById('result-icon').textContent = '○';
    document.getElementById('result-icon').style.background = 'linear-gradient(135deg,#fbbf24,#d97706)';
  }
}
