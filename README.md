# XIMA Assessment Hub

Exam planning and scheduling for assessment centres. Manage exam boards, qualifications, subjects, papers, exam series, sessions, and key dates — then view everything in a filterable calendar.

## Tech Stack

- **Next.js 16** (App Router)
- **TypeScript**
- **Tailwind CSS**
- **MySQL** + **Prisma**
- **FullCalendar**

## Getting Started

### Prerequisites

- Node.js 20+
- MySQL database

### Setup

1. Install dependencies:

```bash
npm install
```

2. Copy the environment file and set your database URL:

```bash
cp .env.example .env
```

3. Start MySQL and phpMyAdmin (Docker):

```bash
docker compose -f docker-compose.dev.yml up -d mysql phpmyadmin
```

phpMyAdmin: http://localhost:8080 (root / rootpassword)

4. Apply migrations and seed sample data:

```bash
npm run db:migrate
npm run db:seed
```

4. Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you'll land on the calendar view.

For **Admin → Import Data** (Edexcel XLSX, AQA/OxfordAQA PDF, Cambridge PDF), start the Python data-processor:

```bash
cd services/data-processor
uvicorn app.main:app --port 8001
```

Ensure `.env` has `DATA_PROCESSOR_URL=http://localhost:8001` (see `.env.example`).

## Features

### Admin Dashboard (`/admin`)

- **Exam Boards** — AQA, Edexcel, OCR, etc.
- **Qualifications** — GCSE, A-Level linked to boards
- **Subjects** — Subject codes under qualifications
- **Papers** — Individual exam papers with duration
- **Exam Series** — Summer 2026, November resits, etc.
- **Exam Sessions** — Scheduled sittings with time and venue
- **CIE Options** — Cambridge Direct option catalogue per series. Expand an option to see component titles, types, durations, examination dates, and AM/PM sessions. Carry forward and other assessment components do not show an examination date. Examination components without a matching exam session show Timetable Missing. Staff can enable or disable every option in a syllabus that includes a chosen component; that action only changes Active.
- **Key Dates** — Deadlines, results days, registration windows
- **Import** — Bulk CSV import for all entity types

### Calendar (`/calendar`)

- Month, week, and list views via FullCalendar
- Filter by exam board, subject, and exam series
- Toggle exam sessions and key dates
- Click events for detail panel
- Students can still use Add to list on an open exam session

### Student registrations and fee statements

- **My Exam Registrations** (`/student/registrations`) uses one tab per configured exam board
- Each board tab has Quick Register and My Registration shortcuts on the left (or above the form on a small screen). The shortcuts stay on screen while the page scrolls.
- Quick register lists only currently open registration windows. Search results appear under the form; Register opens that board's registration list
- Pearson Edexcel and Oxford AQA: search by registration window, series, and subject, then register one exam session at a time
- Cambridge (CIE): Quick register — search a syllabus, choose an Entry Option, then Register. Registration Guide on the right opens a centre dialog that asks what the student is taking, one question at a time, and registers the matching option. A Level students choose the entry route; previous AS series show year and month. If more than one option still matches, the guide shows Pending EO Confirmation. Confirmation shows Matched Entry Option with the option code. My Registration lists each syllabus separately, including same-named syllabi such as 0478 and 9618 Computer Science.
- **My fee statements** (`/student/fee-statements`) uses the same exam board tabs above Filter (All / Unpaid / Paid)

## Data Model

```
ExamBoard
  └── Qualification
        └── Subject
              └── Paper
                    └── ExamSession ← ExamSeries
  └── ExamSeries
  └── KeyDate (optional links to Subject / ExamSeries)
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Generate Prisma client and build |
| `npm run db:migrate` | Apply migrations (preferred) |
| `npm run db:push` | Push schema without migration files |
| `npm run db:seed` | Seed sample data |
| `npm run db:studio` | Open Prisma Studio |

## Production Deployment (Ubuntu + Docker Compose)

Production stack: **Next.js app** + **Python data-processor** + **MySQL 8** in Docker, with **Nginx** on the Ubuntu host as reverse proxy for `https://exam.shssip-iedu.cn`.

### Prerequisites

- Ubuntu server with Docker Engine and Docker Compose plugin
- Nginx installed on the host
- DNS `exam.shssip-iedu.cn` pointing to the server

### Deploy steps

1. Copy the production environment template:

```bash
cp .env.production.example .env
```

2. Edit `.env` — set strong values for `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `AUTH_SECRET`, `ADMIN_PASSWORD`, and ensure `DATABASE_URL` uses host `mysql` (the Docker service name).

3. Build and start containers:

```bash
docker compose up -d --build
```

The app image build runs `prisma generate` and `next build`, including TypeScript. The builder stage sets `NODE_OPTIONS=--max-old-space-size=2048` so that type check can load the generated Prisma client. The running app container stays at 1024 MB.

4. Apply database migrations:

```bash
docker compose exec app npx prisma migrate deploy
```

5. Seed initial data (admin user and sample records):

```bash
docker compose exec app npx prisma db seed
```

6. Configure Nginx on the host:

```bash
sudo cp deploy/nginx/exam.shssip-iedu.cn.conf /etc/nginx/sites-available/exam.shssip-iedu.cn.conf
sudo ln -sf /etc/nginx/sites-available/exam.shssip-iedu.cn.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d exam.shssip-iedu.cn
sudo nginx -t && sudo systemctl reload nginx
```

The app container listens on `127.0.0.1:3000` only. MySQL and the data-processor are reachable only on the internal Docker network (`data-processor:8001`).

### Production files

| File | Purpose |
|------|---------|
| `Dockerfile` | Production Next.js image (`prisma generate`, `next build`, `npm run start`) |
| `docker-compose.yml` | Production `app` + `data-processor` + `mysql` services |
| `docker-compose.dev.yml` | Local dev MySQL / phpMyAdmin / data-processor |
| `.env.production.example` | Production environment template |
| `deploy/nginx/exam.shssip-iedu.cn.conf` | Nginx reverse proxy config |
| `scripts/backup-mysql.sh` | MySQL backup to `backups/mysql/` |
| `scripts/restore-mysql.sh` | Restore MySQL from a backup file |

### Database backup & restore

**In-app scheduled backups (production Docker):** the `backup-cron` service polls the app every 15 minutes. Set `BACKUP_CRON_SECRET` in `.env`, enable Backup in Admin → Backup Settings, and choose frequency/time (default timezone `Asia/Shanghai`; Weekly = Monday, Monthly = 1st). Manual host scripts:

```bash
chmod +x scripts/backup-mysql.sh scripts/restore-mysql.sh
./scripts/backup-mysql.sh
./scripts/restore-mysql.sh backups/mysql/xima_assessment_hub_YYYYMMDD_HHMMSS.sql.gz
```

### Useful commands

```bash
docker compose logs -f app
docker compose ps
docker compose exec app npx prisma migrate deploy
docker compose up -d --build
```

### Fix failed migration history (existing production DB)

If `prisma migrate deploy` reports **P3009** (failed migration in `_prisma_migrations`) and the database already has most tables (e.g. only one failed row for `20260626180000_registration_window_timing_refactor`):

```bash
chmod +x scripts/repair-migration-history.sh scripts/backup-mysql.sh
./scripts/repair-migration-history.sh
docker compose up -d --build
```

This script:

1. Backs up MySQL
2. Clears failed migration records (`resolve --rolled-back` / `--applied`)
3. Runs `migrate deploy`, auto-marking migrations as applied when objects already exist
4. Applies idempotent patches for critical v0.5.0 columns (audit log billing scope, registration numbers)

Optional: inspect orphan empty workspaces from failed registration submits:

```bash
docker compose exec -T mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" xima_assessment_hub \
  < scripts/cleanup-orphan-registration-workspaces.sql
```

### Rebuild MySQL from scratch (deletes all data)

**Recommended (baseline dump from Git):**

```bash
cp .env.production .env
chmod +x scripts/restore-baseline-database.sh
./scripts/restore-baseline-database.sh
```

**Alternative (migrations + seed, no baseline file):**

```bash
chmod +x scripts/rebuild-mysql.sh
./scripts/rebuild-mysql.sh
```

Production environment is committed as `.env.production` (copy to `.env` on the server).

Regenerate baseline dump on dev:

```bash
./scripts/export-baseline-database.sh
```

### Reset database (delete all data and rebuild)

**Destructive.** Drops the entire database, runs all migrations, and seeds admin + sample data.

```bash
chmod +x scripts/reset-production-database.sh scripts/backup-mysql.sh
./scripts/reset-production-database.sh
# Type RESET when prompted
```

Skip backup: `SKIP_BACKUP=1 ./scripts/reset-production-database.sh`

Manual equivalent:

```bash
docker compose exec mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e \
  "DROP DATABASE IF EXISTS xima_assessment_hub; CREATE DATABASE xima_assessment_hub CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
docker compose exec app npx prisma migrate deploy
docker compose exec app npx prisma db seed
docker compose up -d --build
```

## CSV Import Format

See the Import page in the admin dashboard for full documentation. Each row requires an `entity` column:

- `examboard` — name, code, description
- `subject` — name, code, qualificationId
- `paper` — code, title, subjectId, duration
- `exam_session` — paperId, examSeriesId, date, startTime, endTime, venue
- `key_date` — title, date, type, description, examBoardId, subjectId, examSeriesId
