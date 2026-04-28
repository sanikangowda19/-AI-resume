# ResumePro — Intelligent Resume Screening System

## Project Structure

```
resumepro/
├── backend/
│   └── app.py              # Flask backend (APIs + DB)
├── frontend/
│   ├── templates/
│   │   ├── index.html      # Home page
│   │   ├── upload.html     # Resume upload page
│   │   └── admin.html      # Admin dashboard
│   └── static/
│       ├── css/
│       │   └── main.css
│       └── js/
│           ├── main.js
│           ├── upload.js
│           └── admin.js
├── uploads/                # Uploaded resumes (auto-created)
├── requirements.txt
└── README.md
```

---

## Setup Instructions (VS Code)

### 1. Prerequisites
- Python 3.8+ installed
- pip installed
- VS Code with Python extension

### 2. Open the project
```bash
cd resumepro
```

### 3. Create a virtual environment (recommended)
```bash
# Windows
python -m venv venv
venv\Scripts\activate

# macOS/Linux
python3 -m venv venv
source venv/bin/activate
```

### 4. Install dependencies
```bash
pip install -r requirements.txt
```

### 5. Run the server
```bash
cd backend
python app.py
```

You should see:
```
* Running on http://127.0.0.1:5000
```

### 6. Open in browser
- **Home Page:** http://localhost:5000
- **Upload Resume:** http://localhost:5000/upload-page
- **Admin Dashboard:** http://localhost:5000/admin

---

## Admin Login
- **Username:** `admin`
- **Password:** `admin123`

---

## How It Works

### Resume Upload Flow
1. Candidate fills in name, email, phone (Step 1)
2. Uploads PDF or DOCX resume (Step 2)
3. Backend extracts text using PyPDF2 / python-docx
4. Skills are matched against 40+ tech keywords
5. Score calculated vs. job requirements keywords
6. Score ≥ 40% → Auto-Shortlisted; below → Rejected
7. Candidate sees result instantly (Step 3)

### Admin Features
- **Dashboard:** Stats cards + donut chart + recent activity
- **Candidates Table:** Search, filter by status, view/delete
- **Candidate Detail Modal:** View all info, edit notes, override status
- **Job Settings:** Update required keywords → all candidates re-scored
- **Download:** Download any uploaded resume file

### Scoring System
- Job keywords are comma-separated (e.g., `python, react, sql, docker`)
- Candidate skills extracted from resume text
- Score = (matched keywords / total keywords) × 100
- Threshold for shortlisting: 40%

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/admin/login` | Admin login |
| POST | `/api/admin/logout` | Admin logout |
| GET | `/api/admin/check` | Check auth status |
| POST | `/api/upload` | Upload resume |
| GET | `/api/candidates` | List all candidates |
| GET | `/api/candidates/<id>` | Get single candidate |
| PUT | `/api/candidates/<id>/shortlist` | Update status |
| DELETE | `/api/candidates/<id>` | Delete candidate |
| GET | `/api/resume/download/<id>` | Download resume |
| GET | `/api/stats` | Dashboard statistics |
| GET | `/api/job-requirements` | Get job requirements |
| POST | `/api/job-requirements` | Update job requirements |

---

## Database Schema (SQLite)

**candidates**
```sql
id, name, email, phone, skills (JSON), resume_path,
resume_filename, shortlisted, score, uploaded_at, notes
```

**admins**
```sql
id, username, password (SHA-256)
```

**job_requirements**
```sql
id, title, keywords, created_at
```
