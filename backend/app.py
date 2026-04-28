from flask import Flask, request, jsonify, send_from_directory, session
from flask_cors import CORS
import os
import sqlite3
import hashlib
import re
from datetime import datetime
from werkzeug.utils import secure_filename
import json

# Try to import PDF/DOCX parsers
try:
    import PyPDF2
    PDF_SUPPORT = True
except ImportError:
    PDF_SUPPORT = False

# Also try pdfplumber as a better PDF fallback
try:
    import pdfplumber
    PDFPLUMBER_SUPPORT = True
except ImportError:
    PDFPLUMBER_SUPPORT = False

try:
    from docx import Document
    DOCX_SUPPORT = True
except ImportError:
    DOCX_SUPPORT = False

app = Flask(__name__, static_folder='../frontend/static', template_folder='../frontend/templates')
app.secret_key = 'resumepro_secret_key_2024'
CORS(app, supports_credentials=True)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_FOLDER = os.path.join(BASE_DIR, '..', 'uploads')
DB_PATH = os.path.join(BASE_DIR, 'resumepro.db')
ALLOWED_EXTENSIONS = {'pdf', 'docx', 'doc'}

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# ─── Database Setup ───────────────────────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    c.executescript('''
        CREATE TABLE IF NOT EXISTS candidates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT,
            skills TEXT,
            resume_path TEXT,
            resume_filename TEXT,
            shortlisted TEXT DEFAULT 'Pending',
            score INTEGER DEFAULT 0,
            uploaded_at TEXT,
            notes TEXT
        );

        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS job_requirements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT,
            keywords TEXT,
            created_at TEXT
        );
    ''')

    # Seed default admin
    admin_pw = hashlib.sha256('admin123'.encode()).hexdigest()
    c.execute("INSERT OR IGNORE INTO admins (username, password) VALUES (?, ?)", ('admin', admin_pw))

    # Seed default job requirements
    c.execute("SELECT COUNT(*) FROM job_requirements")
    if c.fetchone()[0] == 0:
        c.execute("INSERT INTO job_requirements (title, keywords, created_at) VALUES (?, ?, ?)",
                  ('Full Stack Developer', 'python,react,sql,javascript,html,css,flask,django,node', datetime.now().isoformat()))

    conn.commit()
    conn.close()

# ─── Helpers ──────────────────────────────────────────────────────────────────

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def extract_text(filepath):
    ext = filepath.rsplit('.', 1)[1].lower()
    text = ''
    try:
        if ext == 'pdf':
            # Try pdfplumber first (more reliable)
            if PDFPLUMBER_SUPPORT:
                with pdfplumber.open(filepath) as pdf:
                    for page in pdf.pages:
                        text += page.extract_text() or ''
            elif PDF_SUPPORT:
                with open(filepath, 'rb') as f:
                    reader = PyPDF2.PdfReader(f)
                    for page in reader.pages:
                        text += page.extract_text() or ''
            # Note: No plain-text fallback for PDFs — binary read produces garbage
        elif ext in ('docx', 'doc') and DOCX_SUPPORT:
            doc = Document(filepath)
            text = '\n'.join([p.text for p in doc.paragraphs])
        # Note: Only parse supported formats; don't read unknown binaries as text
    except Exception as e:
        print(f"Text extraction error: {e}")
    return text

def extract_info(text, filename):
    """Extract name, email, phone, skills from resume text."""
    # Email
    email_match = re.findall(r'[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}', text)
    email = email_match[0] if email_match else ''

    # Phone
    phone_match = re.findall(r'[\+\(]?[0-9][0-9 .\-\(\)]{7,}[0-9]', text)
    phone = phone_match[0].strip() if phone_match else ''

    # Name: try first non-empty line or derive from filename
    name = ''
    for line in text.split('\n'):
        line = line.strip()
        if line and len(line) > 2 and len(line) < 60 and not re.search(r'[@\d]', line):
            name = line
            break
    if not name:
        base = os.path.splitext(filename)[0]
        name = base.replace('_', ' ').replace('-', ' ').title()

    return name, email, phone

SKILL_KEYWORDS = [
    'python', 'javascript', 'typescript', 'java', 'c++', 'c#', 'go', 'rust', 'php', 'ruby', 'swift', 'kotlin',
    'react', 'vue', 'angular', 'svelte', 'next.js', 'nuxt', 'node', 'express', 'fastapi', 'flask', 'django',
    'spring', 'laravel', 'rails',
    'sql', 'mysql', 'postgresql', 'mongodb', 'redis', 'sqlite', 'cassandra', 'dynamodb',
    'html', 'css', 'sass', 'tailwind', 'bootstrap', 'jquery',
    'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'terraform', 'ci/cd', 'git', 'linux',
    'machine learning', 'deep learning', 'tensorflow', 'pytorch', 'scikit-learn', 'nlp', 'computer vision',
    'rest api', 'graphql', 'microservices', 'devops', 'agile', 'scrum',
    'figma', 'photoshop', 'ui/ux', 'product management', 'data analysis', 'tableau', 'power bi',
]

def extract_skills(text):
    text_lower = text.lower()
    found = [skill for skill in SKILL_KEYWORDS if skill in text_lower]
    return list(set(found))

def score_resume(skills, job_keywords_str):
    if not job_keywords_str:
        return 0, 'Pending'
    required = [k.strip().lower() for k in job_keywords_str.split(',') if k.strip()]
    if not required:
        return 0, 'Pending'
    # If no skills were extracted (e.g. text extraction failed), leave as Pending
    if not skills:
        return 0, 'Pending'
    skills_lower = [s.lower() for s in skills]
    matched = sum(1 for kw in required if any(kw in s for s in skills_lower))
    score = int((matched / len(required)) * 100)
    status = 'Shortlisted' if score >= 40 else 'Rejected'
    return score, status

# ─── Routes ───────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return send_from_directory('../frontend/templates', 'index.html')

@app.route('/upload-page')
def upload_page():
    return send_from_directory('../frontend/templates', 'upload.html')

@app.route('/admin')
def admin_page():
    return send_from_directory('../frontend/templates', 'admin.html')

@app.route('/static/<path:filename>')
def static_files(filename):
    return send_from_directory('../frontend/static', filename)

# ─── Auth ─────────────────────────────────────────────────────────────────────

@app.route('/api/admin/login', methods=['POST'])
def admin_login():
    data = request.get_json()
    username = data.get('username', '')
    password = hashlib.sha256(data.get('password', '').encode()).hexdigest()
    conn = get_db()
    admin = conn.execute("SELECT * FROM admins WHERE username=? AND password=?", (username, password)).fetchone()
    conn.close()
    if admin:
        session['admin'] = username
        return jsonify({'success': True, 'message': 'Login successful'})
    return jsonify({'success': False, 'message': 'Invalid credentials'}), 401

@app.route('/api/admin/logout', methods=['POST'])
def admin_logout():
    session.pop('admin', None)
    return jsonify({'success': True})

@app.route('/api/admin/check', methods=['GET'])
def check_auth():
    return jsonify({'authenticated': 'admin' in session})

# ─── Upload Resume ─────────────────────────────────────────────────────────────

@app.route('/api/upload', methods=['POST'])
def upload_resume():
    if 'resume' not in request.files:
        return jsonify({'success': False, 'message': 'No file uploaded'}), 400

    file = request.files['resume']
    if not file or not allowed_file(file.filename):
        return jsonify({'success': False, 'message': 'Invalid file type. Use PDF or DOCX.'}), 400

    filename = secure_filename(file.filename)
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_')
    filename = timestamp + filename
    filepath = os.path.join(UPLOAD_FOLDER, filename)
    file.save(filepath)

    # Extract text & info
    text = extract_text(filepath)
    name, email, phone = extract_info(text, filename)
    skills = extract_skills(text)

    # Override with form fields if provided
    form_name = request.form.get('name', '').strip()
    form_email = request.form.get('email', '').strip()
    form_phone = request.form.get('phone', '').strip()
    if form_name: name = form_name
    if form_email: email = form_email
    if form_phone: phone = form_phone

    # Score against current job
    conn = get_db()
    job = conn.execute("SELECT keywords FROM job_requirements ORDER BY id DESC LIMIT 1").fetchone()
    job_kw = job['keywords'] if job else ''
    score, status = score_resume(skills, job_kw)

    conn.execute('''INSERT INTO candidates (name, email, phone, skills, resume_path, resume_filename, shortlisted, score, uploaded_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)''',
                 (name, email, phone, json.dumps(skills), filepath, filename, status, score, datetime.now().isoformat()))
    conn.commit()
    conn.close()

    return jsonify({
        'success': True,
        'message': 'Resume uploaded successfully!',
        'candidate': {'name': name, 'email': email, 'skills': skills, 'score': score, 'status': status}
    })

# ─── Admin APIs ───────────────────────────────────────────────────────────────

@app.route('/api/candidates', methods=['GET'])
def get_candidates():
    search = request.args.get('search', '')
    status_filter = request.args.get('status', '')
    conn = get_db()
    query = "SELECT * FROM candidates WHERE 1=1"
    params = []
    if search:
        query += " AND (name LIKE ? OR email LIKE ? OR skills LIKE ?)"
        params += [f'%{search}%', f'%{search}%', f'%{search}%']
    if status_filter:
        query += " AND shortlisted = ?"
        params.append(status_filter)
    query += " ORDER BY uploaded_at DESC"
    rows = conn.execute(query, params).fetchall()
    conn.close()
    candidates = []
    for r in rows:
        c = dict(r)
        try:
            c['skills'] = json.loads(c['skills']) if c['skills'] else []
        except:
            c['skills'] = []
        candidates.append(c)
    return jsonify({'success': True, 'candidates': candidates})

@app.route('/api/candidates/<int:cid>', methods=['GET'])
def get_candidate(cid):
    conn = get_db()
    row = conn.execute("SELECT * FROM candidates WHERE id=?", (cid,)).fetchone()
    conn.close()
    if not row:
        return jsonify({'success': False}), 404
    c = dict(row)
    try:
        c['skills'] = json.loads(c['skills']) if c['skills'] else []
    except:
        c['skills'] = []
    return jsonify({'success': True, 'candidate': c})

@app.route('/api/candidates/<int:cid>/shortlist', methods=['PUT'])
def update_shortlist(cid):
    data = request.get_json()
    status = data.get('status', 'Pending')
    notes = data.get('notes', '')
    conn = get_db()
    conn.execute("UPDATE candidates SET shortlisted=?, notes=? WHERE id=?", (status, notes, cid))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/candidates/<int:cid>', methods=['DELETE'])
def delete_candidate(cid):
    conn = get_db()
    row = conn.execute("SELECT resume_path FROM candidates WHERE id=?", (cid,)).fetchone()
    if row:
        try:
            os.remove(row['resume_path'])
        except:
            pass
        conn.execute("DELETE FROM candidates WHERE id=?", (cid,))
        conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/resume/download/<int:cid>')
def download_resume(cid):
    conn = get_db()
    row = conn.execute("SELECT resume_path, resume_filename FROM candidates WHERE id=?", (cid,)).fetchone()
    conn.close()
    if not row:
        return jsonify({'error': 'Not found'}), 404
    directory = os.path.dirname(row['resume_path'])
    filename = os.path.basename(row['resume_path'])
    return send_from_directory(directory, filename, as_attachment=True, download_name=row['resume_filename'])

@app.route('/api/stats', methods=['GET'])
def get_stats():
    conn = get_db()
    total = conn.execute("SELECT COUNT(*) FROM candidates").fetchone()[0]
    shortlisted = conn.execute("SELECT COUNT(*) FROM candidates WHERE shortlisted='Shortlisted'").fetchone()[0]
    rejected = conn.execute("SELECT COUNT(*) FROM candidates WHERE shortlisted='Rejected'").fetchone()[0]
    pending = conn.execute("SELECT COUNT(*) FROM candidates WHERE shortlisted='Pending'").fetchone()[0]
    avg_score = conn.execute("SELECT AVG(score) FROM candidates").fetchone()[0] or 0
    conn.close()
    return jsonify({
        'total': total, 'shortlisted': shortlisted,
        'rejected': rejected, 'pending': pending,
        'avg_score': round(avg_score, 1)
    })

@app.route('/api/job-requirements', methods=['GET'])
def get_job_requirements():
    conn = get_db()
    row = conn.execute("SELECT * FROM job_requirements ORDER BY id DESC LIMIT 1").fetchone()
    conn.close()
    return jsonify({'success': True, 'job': dict(row) if row else {}})

@app.route('/api/job-requirements', methods=['POST'])
def update_job_requirements():
    data = request.get_json()
    title = data.get('title', '')
    keywords = data.get('keywords', '')
    conn = get_db()
    conn.execute("INSERT INTO job_requirements (title, keywords, created_at) VALUES (?, ?, ?)",
                 (title, keywords, datetime.now().isoformat()))
    # Re-score all candidates
    candidates = conn.execute("SELECT id, skills FROM candidates").fetchall()
    for c in candidates:
        try:
            skills = json.loads(c['skills']) if c['skills'] else []
        except:
            skills = []
        score, status = score_resume(skills, keywords)
        conn.execute("UPDATE candidates SET score=?, shortlisted=? WHERE id=?", (score, status, c['id']))
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'message': 'Job requirements updated and candidates re-scored!'})

if __name__ == '__main__':
    init_db()
    app.run(debug=True, port=5000)
