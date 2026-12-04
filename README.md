# Online Learning & Course Recommendation Platform

**Application name:** LearnSphere

**Project type:** Academic full-stack web application

LearnSphere is an online learning platform for discovering courses, enrolling in lessons, tracking progress, and finding related learning options. The application combines a Next.js web client with a NestJS REST API, Prisma ORM, and PostgreSQL.

## Abstract

The project provides a central place for learners to browse a small course catalogue and manage their learning activity. Learners can register, search and filter courses, inspect lesson outlines, enroll, record completed lessons, save courses, and submit ratings and written reviews. A lightweight recommendation feature uses course text and learner activity such as views, enrollment, ratings, and wishlist entries. Recommendations are calculated by the application; no external AI model is connected.

## Problem statement

Learners often need to search across disconnected sources to find suitable courses and then track their progress separately. A compact learning platform can make course discovery, enrollment, progress tracking, and next-course discovery available in one consistent interface.

## Project objectives

- Provide a responsive course discovery experience.
- Support learner registration and JWT-based sign-in.
- Make course details and lesson outlines easy to inspect.
- Record enrollments and lesson completion as learning progress.
- Let learners save courses and leave ratings and written reviews.
- Provide content-based similar-course and activity-informed recommendations.
- Keep the data and API in a maintainable relational application architecture.

## Technologies

| Area | Technology |
| --- | --- |
| Web application | Next.js 14, React 18, TypeScript |
| Styling | Tailwind CSS and project-specific CSS |
| API | NestJS 10, TypeScript, REST |
| Validation and authentication | NestJS ValidationPipe, JWT, bcrypt |
| Data access | Prisma ORM |
| Database | PostgreSQL 16 |
| Optional infrastructure | Docker Compose, Redis, Meilisearch, FastAPI recommender source |

Redis, Meilisearch, and the standalone FastAPI recommender are not required for the implemented local MVP flows. The NestJS API currently performs course search and recommendations using PostgreSQL data.

## System architecture

```text
Learner's browser
       |
       | Next.js application (http://localhost:3000)
       | JSON requests, JWT bearer token for protected actions
       v
NestJS REST API (http://localhost:3001)
       |
       | Prisma Client
       v
PostgreSQL database (database: lms)
```

The web client reads the API URL from `NEXT_PUBLIC_API_URL` and defaults to `http://localhost:3001`. The API enables CORS for the browser client. User-specific routes require a valid bearer token.

## Application modules

### Frontend

The Next.js application in `apps/web` contains:

- LearnSphere landing page and responsive course catalogue.
- Search by course text, category filtering, and difficulty-level filtering.
- Course detail dialog with lessons and similar courses.
- Registration and sign-in forms.
- My Learning view with lesson progress and completion actions.
- Wishlist management, course ratings, and written reviews.
- Picked for you recommendations based on the signed-in learner's activity.

### Backend

The NestJS application in `apps/api` contains:

- Authentication endpoints with hashed passwords and signed JWTs.
- Course, lesson, and catalogue search endpoints.
- Protected enrollment, progress, wishlist, rating, and interaction routes.
- Content-based similar-course and personalized recommendation logic.
- Prisma database access and migrations in `apps/api/prisma`.

## Database description

The PostgreSQL database is named `lms`. The Prisma schema defines these main tables/models:

- `User`: learner and instructor accounts; passwords are stored as bcrypt hashes.
- `Course`: course description, category, difficulty, price, tags, and instructor.
- `Lesson`: ordered course lesson content and duration.
- `Enrollment`: learner-course relationship and completion status.
- `Progress`: per-lesson completion and watched-time records.
- `Rating`: one rating and optional written review per learner and course.
- `Wishlist`: saved courses per learner.
- `Interaction`: learner course-view and lesson-completion activity used by recommendations.
- `Quiz` and `QuizAttempt`: present in the schema, but quiz-taking is not part of the current UI/API flows.

The seed script inserts or updates six sample courses and their lesson outlines. It does not need to be rerun to use an already seeded database.

## Main features

- Browse course cards with category, level, price, and average-rating information.
- Search course titles/descriptions and filter by category and difficulty.
- View course descriptions, instructor, tags, lesson outlines, and similar courses.
- Register and sign in; protected actions use JWT authentication.
- Enroll in courses and view enrolled courses in My Learning.
- Mark lessons complete and see course progress update.
- Add or remove courses from the wishlist.
- Submit a 1–5 star rating with a written review.
- Receive similar-course suggestions from course text, tags, category, and level.
- Receive personalized suggestions using course content and recorded learner activity, with a content/popularity fallback for new users.

## Screenshots

The images below are genuine screenshots supplied with the project handover. They have been copied unchanged into `docs/screenshots/`.

### Homepage

![LearnSphere homepage](docs/screenshots/homepage.png)

The landing page presents LearnSphere branding, the forest-green hero, and the course-discovery call to action.

### Course search and filters

![Course catalogue with search and level filter](docs/screenshots/course-catalog-search-filter.png)

This capture shows a text search and beginner-level filter applied to the catalogue.

![Filtered course result](docs/screenshots/filtered-course-result.png)

This capture shows a course card returned by the active catalogue filters.

### Course details and lessons

![Course details, lesson outline, and rating controls](docs/screenshots/course-details-lessons-rating.png)

The course dialog shows the course description, tags, ordered lessons, enrollment action, and rating controls.

### My Learning and progress

![Enrolled courses and progress indicators](docs/screenshots/my-learning-progress.png)

The learner dashboard displays enrolled courses and their recorded completion percentages.

### Wishlist

![Saved courses in the wishlist](docs/screenshots/wishlist.png)

The wishlist view displays courses saved by the signed-in learner.

### Screenshots still needed

The supplied screenshots do not show these states. Capture them from the running application and save them in `docs/screenshots/` using these filenames; do not use mockups:

1. `course-catalog-all-six.png` — the unfiltered **All courses** view with all six course cards visible.
2. `registration-login.png` — the registration form or sign-in form before submitting.
3. `personalized-recommendations.png` — the **Picked for you** tab for a signed-in learner, with recommendation cards visible.
4. `submitted-course-review.png` — a course detail view showing a persisted written review and its rating. The supplied course-detail capture shows the rating controls but not a submitted written review.

## Installation and setup

### Prerequisites

- Node.js 20 or newer.
- pnpm available as `pnpm.cmd` on Windows.
- PostgreSQL 16 running locally.
- A PostgreSQL database named `lms`.

Docker is optional; the normal local workflow uses the installed PostgreSQL service.

If needed, create the database once in `psql` or pgAdmin:

```sql
CREATE DATABASE lms;
```

### Configure the API

From the project root, copy the safe template and edit the database URL and JWT secret with local values:

```powershell
Copy-Item .env.example apps\api\.env
```

`apps/api/.env` is ignored by Git. Do not commit it. The template contains placeholders only.

### Install, migrate, and seed

```powershell
Set-Location apps\api
pnpm.cmd install
pnpm.cmd exec prisma generate
pnpm.cmd exec prisma migrate deploy
pnpm.cmd run seed
```

The seed creates missing sample instructor/student records with a randomly generated password unless `SEED_ACCOUNT_PASSWORD` is configured in the local API environment. Learners should register through the application rather than rely on a shared demo password.

Install web dependencies in a second terminal:

```powershell
Set-Location apps\web
pnpm.cmd install
```

The web app defaults to the API at `http://localhost:3001`. To override it locally, set `NEXT_PUBLIC_API_URL` in the ignored `apps/web/.env.local`.

## Running the project

### VS Code

Run the task **START FULL PROJECT**. It starts the API and frontend in separate terminals:

- Frontend: http://localhost:3000
- API health endpoint: http://localhost:3001

### Separate terminals

API terminal:

```powershell
Set-Location apps\api
pnpm.cmd run start:dev
```

Frontend terminal:

```powershell
Set-Location apps\web
pnpm.cmd run dev
```

### Production builds

```powershell
Set-Location apps\web
pnpm.cmd run build

Set-Location ..\api
pnpm.cmd run build
```

### Optional Docker Compose

For the optional Compose stack, copy `.env.example` to the project-root `.env` and set unique values for `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL_DOCKER`, `JWT_SECRET`, and `MEILI_MASTER_KEY` before starting Compose. Never commit the resulting `.env` file.

## API overview

The API is served from `http://localhost:3001` (routes do not use an `/api` prefix).

| Method | Route | Authentication | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | No | API health check |
| `POST` | `/auth/register` | No | Create a learner account |
| `POST` | `/auth/login` | No | Authenticate and return a JWT |
| `GET` | `/courses?q=&category=&level=` | No | Search/filter the course catalogue |
| `GET` | `/courses/:id` | No | Course details, lessons, and ratings |
| `GET` | `/courses/:id/lessons` | No | Ordered lessons for a course |
| `POST` | `/enrollments` | Bearer JWT | Enroll in a course |
| `GET` | `/enrollments/me` | Bearer JWT | List the signed-in learner's courses |
| `POST` | `/progress` | Bearer JWT | Record lesson completion |
| `GET` | `/progress/me` | Bearer JWT | Read learning progress |
| `GET` | `/wishlists/me` | Bearer JWT | Read saved courses |
| `POST` | `/wishlists` | Bearer JWT | Save a course |
| `DELETE` | `/wishlists/:courseId` | Bearer JWT | Remove a saved course |
| `POST` | `/ratings` | Bearer JWT | Submit/update a rating and review |
| `POST` | `/interactions` | Bearer JWT | Record learner course activity |
| `GET` | `/recommend/user` | Bearer JWT | Personalized course recommendations |
| `GET` | `/recommend/similar?course_id=<id>` | No | Similar-course recommendations |

## Known limitations and future enhancements

- Course prices are informational; payment and checkout are not implemented.
- Lessons use text content; video hosting/playback is not implemented.
- Quiz and certificate models exist in Prisma, but learner-facing quiz/certificate flows are not implemented.
- Recommendation scoring is a transparent content/activity heuristic, not a trained or external AI model.
- Password reset, email verification, production rate limiting, and hosted media are future work.
- Four additional screenshots are listed above; the supplied images do not contain those states.

## Repository safety

The root `.gitignore` excludes `.env` files, dependencies, build output, logs, Python caches, and local certificates/keys. `.env.example` contains placeholders only. Keep real database credentials and JWT secrets in ignored local environment files.
