"use client";

import { FormEvent, useEffect, useMemo, useState } from 'react';

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

type Lesson = { id: string; title: string; contentMd: string; order: number; durationS: number };
type Rating = { id: string; stars: number; comment?: string | null; user?: { name?: string | null } };
type Course = {
  id: string;
  title: string;
  subtitle?: string | null;
  desc: string;
  category: string;
  level: string;
  price: number;
  tags: string[];
  lessons?: Lesson[];
  ratings?: Rating[];
  author?: { name?: string | null };
};
type Enrollment = {
  id: string;
  status: string;
  course: Course;
  progress: Array<{ lessonId: string; completed: boolean }>;
};
type User = { id: string; email: string; name?: string };
type WishlistEntry = { course: Course };

async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(result.message) ? result.message.join(', ') : result.message;
    throw new Error(message || `Request failed (${response.status})`);
  }
  return result as T;
}

export default function Home() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [catalogReload, setCatalogReload] = useState(0);
  const [token, setToken] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Course | null>(null);
  const [similarCourses, setSimilarCourses] = useState<Course[]>([]);
  const [reviewText, setReviewText] = useState('');
  const [reviewStars, setReviewStars] = useState(5);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'catalog' | 'recommended' | 'learning' | 'saved'>('catalog');
  const [activeLesson, setActiveLesson] = useState<{ course: Course; lesson: Lesson } | null>(null);
  const [busy, setBusy] = useState(false);

  const categories = useMemo(() => Array.from(new Set(courses.map((course) => course.category))).sort(), [courses]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem('learnsphere-token');
    const savedUser = window.localStorage.getItem('learnsphere-user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser) as User);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (category) params.set('category', category);
    if (level) params.set('level', level);
    setCatalogLoading(true);
    setCatalogError('');
    request<Course[]>(`/courses${params.size ? `?${params}` : ''}`)
      .then((items) => {
        if (!Array.isArray(items)) throw new Error('The course service returned an unexpected response.');
        if (active) setCourses(items);
      })
      .catch((error: Error) => {
        if (active) {
          setCourses([]);
          setCatalogError(error.message);
        }
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, category, level, catalogReload]);

  useEffect(() => {
    if (!token) return;
    Promise.all([
      request<Enrollment[]>('/enrollments/me', token),
      request<WishlistEntry[]>('/wishlists/me', token),
      request<{ items: string[] }>('/recommend/user', token),
    ])
      .then(([myCourses, saved, recs]) => {
        setEnrollments(myCourses);
        setWishlist(saved);
        setRecommendations(recs.items);
      })
      .catch((error: Error) => setNotice(`Could not load your learning account: ${error.message}`));
  }, [token]);

  async function refreshRecommendations() {
    if (!token) return;
    try {
      const result = await request<{ items: string[] }>('/recommend/user', token);
      setRecommendations(result.items);
    } catch (error) {
      setNotice(`Could not refresh recommendations: ${(error as Error).message}`);
    }
  }

  async function openCourse(course: Course) {
    setSelected(course);
    setReviewText('');
    setReviewStars(5);
    setSimilarCourses([]);
    try {
      const [detail, similar, allCourses] = await Promise.all([
        request<Course>(`/courses/${course.id}`),
        request<{ items: string[] }>(`/recommend/similar?course_id=${encodeURIComponent(course.id)}`),
        request<Course[]>('/courses'),
      ]);
      setSelected(detail);
      const coursesById = new Map(allCourses.map((item) => [item.id, item]));
      setSimilarCourses(similar.items.map((id) => coursesById.get(id)).filter((item): item is Course => !!item));
    } catch (error) {
      setNotice(`Could not load course details: ${(error as Error).message}`);
    }
    if (token) {
      try {
        await request('/interactions', token, {
          method: 'POST',
          body: JSON.stringify({ courseId: course.id, event: 'view' }),
        });
        await refreshRecommendations();
      } catch (error) {
        setNotice(`Could not record course activity: ${(error as Error).message}`);
      }
    }
  }

  function navigateToCollection(tab: 'catalog' | 'recommended' | 'learning' | 'saved') {
    setActiveTab(tab);
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await request<{ token: string; user: User }>(
        isRegister ? '/auth/register' : '/auth/login',
        undefined,
        {
          method: 'POST',
          body: JSON.stringify(isRegister ? { email, password, name } : { email, password }),
        },
      );
      window.localStorage.setItem('learnsphere-token', result.token);
      window.localStorage.setItem('learnsphere-user', JSON.stringify(result.user));
      setToken(result.token);
      setUser(result.user);
      setNotice(`Welcome${result.user.name ? `, ${result.user.name}` : ''}!`);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    window.localStorage.removeItem('learnsphere-token');
    window.localStorage.removeItem('learnsphere-user');
    setToken('');
    setUser(null);
    setEnrollments([]);
    setWishlist([]);
    setRecommendations([]);
    setActiveTab('catalog');
    setQuery('');
    setCategory('');
    setLevel('');
    setNotice('You have signed out.');
  }

  async function enroll(course: Course) {
    if (!token) {
      setNotice('Sign in or create an account to enroll in a course.');
      document.getElementById('account')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    try {
      await request('/enrollments', token, { method: 'POST', body: JSON.stringify({ courseId: course.id }) });
      setNotice(`You are enrolled in ${course.title}. Find it in My learning.`);
      setActiveTab('learning');
      setSelected(null);
      setEnrollments(await request<Enrollment[]>('/enrollments/me', token));
      await refreshRecommendations();
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  async function toggleWishlist(course: Course) {
    if (!token) {
      setNotice('Sign in to save courses to your wishlist.');
      return;
    }
    const saved = wishlist.some((entry) => entry.course.id === course.id);
    try {
      if (saved) {
        await request(`/wishlists/${course.id}`, token, { method: 'DELETE' });
      } else {
        await request('/wishlists', token, { method: 'POST', body: JSON.stringify({ courseId: course.id }) });
      }
      setWishlist(await request<WishlistEntry[]>('/wishlists/me', token));
      setNotice(saved ? 'Removed from your wishlist.' : 'Course saved to your wishlist.');
      await refreshRecommendations();
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  async function rateCourse(course: Course, stars: number, comment: string) {
    if (!token) {
      setNotice('Sign in to rate a course.');
      return;
    }
    if (!comment.trim()) {
      setNotice('Write a short review before submitting your rating.');
      return;
    }
    try {
      await request('/ratings', token, {
        method: 'POST',
        body: JSON.stringify({ courseId: course.id, stars, comment: comment.trim() }),
      });
      const updated = await request<Course>(`/courses/${course.id}`);
      setCourses((items) => items.map((item) => (item.id === updated.id ? updated : item)));
      setSelected(updated);
      setReviewText('');
      setNotice('Thanks for sharing your review.');
      await refreshRecommendations();
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  async function completeLesson(course: Course, lesson: Lesson) {
    try {
      await request('/progress', token, {
        method: 'POST',
        body: JSON.stringify({ courseId: course.id, lessonId: lesson.id, completed: true }),
      });
      setEnrollments(await request<Enrollment[]>('/enrollments/me', token));
      await request('/interactions', token, {
        method: 'POST',
        body: JSON.stringify({ courseId: course.id, event: 'lesson_complete' }),
      });
      await refreshRecommendations();
      setNotice('Lesson marked complete. Your progress has been saved.');
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  const recommendedCourses = courses.filter((course) => recommendations.includes(course.id));
  const savedCourses = wishlist.map((entry) => entry.course);
  const visibleCourses =
    activeTab === 'recommended'
      ? recommendedCourses
      : activeTab === 'saved'
        ? savedCourses
        : courses;

  function averageRating(course: Course) {
    if (!course.ratings?.length) return 'New';
    const average = course.ratings.reduce((sum, rating) => sum + rating.stars, 0) / course.ratings.length;
    return `${average.toFixed(1)} (${course.ratings.length})`;
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" aria-label="LearnSphere home">
          <span className="brand-mark">L</span>
          <span>LearnSphere<small>LEARN WITH PURPOSE</small></span>
        </a>
        <nav className="nav-links" aria-label="Main navigation">
          <a href="#catalog">Explore</a>
          <button onClick={() => navigateToCollection('learning')}>My learning</button>
          <button onClick={() => navigateToCollection('saved')}>Wishlist{wishlist.length ? ` (${wishlist.length})` : ''}</button>
        </nav>
        <div className="account-nav">
          {user ? (
            <>
              <span className="welcome-name">Hi, {user.name || user.email}</span>
              <button className="button button-outline" onClick={signOut}>Sign out</button>
            </>
          ) : (
            <a className="button button-dark" href="#account">Sign in</a>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow light-eyebrow">LEARN SOMETHING THAT MOVES YOU</span>
          <h1>Small steps.<br />Remarkable skills.</h1>
          <p>Expert-led courses and a learning path shaped around what you want to achieve next.</p>
          <div className="hero-actions">
            <a className="button button-light" href="#catalog">Explore courses <span aria-hidden="true">-&gt;</span></a>
            <a className="hero-secondary" href="#account">Start learning free</a>
          </div>
          <div className="hero-proof"><span className="proof-dot" /> Practical courses. Learn at your own pace.</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-glow" />
          <div className="art-card art-card-back"><span>YOUR NEXT CHAPTER</span><strong>Starts here.</strong><i /></div>
          <div className="art-card art-card-main"><div className="art-icon">01</div><span>THE CREATIVE PRACTICE</span><strong>Ideas become<br />real-world skills.</strong><div className="art-line" /><small>LEARN AT YOUR OWN PACE</small></div>
          <div className="art-stamp">GROW<br />CURIOUS</div>
        </div>
      </section>

      <section className="trust-row">
        <p>GOOD THINGS GROW WITH PRACTICE</p>
        <div><strong>{courses.length || '06'}</strong><span> CURATED COURSES</span></div>
        <div><strong>03</strong><span> SKILL LEVELS</span></div>
        <div><strong>YOU</strong><span> SET THE PACE</span></div>
      </section>

      <section className="content-section" id="catalog">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FIND YOUR NEXT SKILL</span>
            <h2>A good place to begin.</h2>
            <p>Explore practical courses made for wherever you are in your journey.</p>
          </div>
          <div className="filters">
            <label className="search-field"><span aria-hidden="true">/</span><input aria-label="Search courses" placeholder="Search courses" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
            <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map((item) => <option key={item}>{item}</option>)}
            </select>
            <select aria-label="Filter by level" value={level} onChange={(event) => setLevel(event.target.value)}>
              <option value="">All levels</option>
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </select>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Course collections">
          <button className={activeTab === 'catalog' ? 'tab active' : 'tab'} onClick={() => setActiveTab('catalog')}>All courses</button>
          <button className={activeTab === 'recommended' ? 'tab active' : 'tab'} onClick={() => setActiveTab('recommended')}>Picked for you</button>
          <button className={activeTab === 'learning' ? 'tab active' : 'tab'} onClick={() => setActiveTab('learning')}>My learning</button>
          <button className={activeTab === 'saved' ? 'tab active' : 'tab'} onClick={() => setActiveTab('saved')}>Saved</button>
        </div>

        {activeTab === 'learning' ? (
          <div className="learning-list">
            {!token && <p className="empty-state">Sign in to see your enrolled courses and learning progress.</p>}
            {token && enrollments.length === 0 && <p className="empty-state">Your learning space is ready. Enroll in a course to get started.</p>}
            {enrollments.map((enrollment) => {
              const course = enrollment.course;
              const completedCount = enrollment.progress.filter((item) => item.completed).length;
              const percentage = course.lessons?.length ? Math.round((completedCount / course.lessons.length) * 100) : 0;
              return (
                <article className="learning-card" key={enrollment.id}>
                  <div className="course-art compact-art"><span>{course.category}</span><strong>{course.title}</strong></div>
                  <div className="learning-info"><span className="eyebrow">{course.category} / {course.level}</span><h3>{course.title}</h3><div className="progress-track"><span style={{ width: `${percentage}%` }} /></div><small>{percentage}% complete</small></div>
                  <button className="button button-dark" onClick={() => {
                    const nextLesson = course.lessons?.find((lesson) => !enrollment.progress.some((progress) => progress.lessonId === lesson.id && progress.completed));
                    if (nextLesson) setActiveLesson({ course, lesson: nextLesson });
                    else setNotice('You have completed every lesson in this course.');
                  }}>Continue learning</button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="course-grid">
            {visibleCourses.map((course, index) => (
              <article className="course-card" key={course.id}>
                <button className={`course-art art-${index % 4}`} onClick={() => openCourse(course)} aria-label={`View ${course.title}`}>
                  <span>{course.category}</span>
                  <strong>{course.title}</strong>
                  <i aria-hidden="true">LS / {String(index + 1).padStart(2, '0')}</i>
                </button>
                <div className="course-card-body">
                  <div className="course-meta"><span>{course.level.toLowerCase()}</span><span>{averageRating(course)} rating</span></div>
                  <button className="course-title" onClick={() => openCourse(course)}>{course.title}</button>
                  <p>{course.subtitle || course.desc}</p>
                  <div className="course-footer"><strong>{course.price ? `$${course.price}` : 'Free'}</strong><button className="text-link" onClick={() => openCourse(course)}>Explore course <span aria-hidden="true">-&gt;</span></button></div>
                </div>
              </article>
            ))}
            {visibleCourses.length === 0 && (
              <div className="empty-state">
                {activeTab === 'catalog' && catalogLoading && <p>Loading courses...</p>}
                {activeTab === 'catalog' && !catalogLoading && catalogError && (
                  <>
                    <p>Could not load courses: {catalogError}</p>
                    <button className="text-link" onClick={() => setCatalogReload((count) => count + 1)}>Try again</button>
                  </>
                )}
                {activeTab === 'catalog' && !catalogLoading && !catalogError && (query || category || level) && <p>No courses match your current search and filters.</p>}
                {activeTab === 'catalog' && !catalogLoading && !catalogError && !query && !category && !level && courses.length === 0 && <p>No courses are available yet.</p>}
                {activeTab === 'saved' && (
                  <>
                    <p>Your wishlist is empty. Saved courses will appear here.</p>
                    <button className="text-link" onClick={() => navigateToCollection('catalog')}>Browse all courses</button>
                  </>
                )}
                {activeTab === 'recommended' && (
                  <>
                    <p>{token ? 'No personalized recommendations yet. Explore a few courses to get started.' : 'Sign in to get recommendations picked for you.'}</p>
                    <button className="text-link" onClick={() => navigateToCollection('catalog')}>Browse all courses</button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="account-section" id="account">
        <div><span className="eyebrow light-eyebrow">YOUR LEARNING SPACE</span><h2>{user ? 'Keep your curiosity going.' : 'Make room for what’s next.'}</h2><p>{user ? 'Your enrolled courses and saved lessons are ready whenever you are.' : 'Create a free account to track progress, save courses, and get recommendations based on your interests.'}</p></div>
        {!user && (
          <form className="auth-form" onSubmit={submitAuth}>
            <div className="auth-heading"><strong>{isRegister ? 'Create your account' : 'Welcome back'}</strong><button type="button" className="switch-auth" onClick={() => setIsRegister(!isRegister)}>{isRegister ? 'Sign in instead' : 'Create account'}</button></div>
            {isRegister && <input aria-label="Your name" placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} required />}
            <input aria-label="Email address" type="email" placeholder="Email address" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <input aria-label="Password" type="password" placeholder="Password (8+ characters)" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
            <button className="button button-light auth-submit" disabled={busy}>{busy ? 'Please wait...' : isRegister ? 'Create account' : 'Sign in'} <span aria-hidden="true">-&gt;</span></button>
            {notice && <p className="form-notice" role="status">{notice}</p>}
          </form>
        )}
        {user && notice && <p className="form-notice" role="status">{notice}</p>}
      </section>

      {notice && !user && <p className="global-notice" role="status">{notice}</p>}

      <footer className="footer"><a className="brand footer-brand" href="#"><span className="brand-mark">L</span><span>LearnSphere<small>LEARN WITH PURPOSE</small></span></a><p>A little progress, every day.</p><span>Online learning for curious minds.</span></footer>

      {selected && (
        <div className="overlay" onClick={() => setSelected(null)} role="presentation">
          <section className="course-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(event) => event.stopPropagation()}>
            <button className="dialog-close" onClick={() => setSelected(null)} aria-label="Close course details">x</button>
            <span className="eyebrow">{selected.category} / {selected.level}</span>
            <h2 id="dialog-title">{selected.title}</h2>
            <p>{selected.desc}</p>
            <div className="dialog-byline">By {selected.author?.name || 'LearnSphere Academy'} · {selected.price ? `$${selected.price}` : 'Free'} · {averageRating(selected)} rating</div>
            <div className="tag-list">{selected.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
            <h3>Course lessons</h3>
            <ol className="lesson-list">{selected.lessons?.map((lesson) => <li key={lesson.id}><span>{lesson.order.toString().padStart(2, '0')}</span>{lesson.title}<small>{Math.round(lesson.durationS / 60)} min</small></li>)}</ol>
            <div className="dialog-actions"><button className="button button-dark" onClick={() => enroll(selected)}>Enroll in course</button><button className="button button-outline" onClick={() => toggleWishlist(selected)}>{wishlist.some((entry) => entry.course.id === selected.id) ? 'Remove saved' : 'Save course'}</button></div>
            <section className="review-form" aria-label="Write a course review">
              <h3>Rate and review</h3>
              <div className="rating-action"><span>Your rating</span><div>{[1, 2, 3, 4, 5].map((stars) => <button type="button" className={reviewStars === stars ? 'selected' : ''} key={stars} aria-label={`Rate ${stars} out of 5`} aria-pressed={reviewStars === stars} onClick={() => setReviewStars(stars)}>{'★'.repeat(stars)}</button>)}</div></div>
              <label htmlFor="course-review">Share what you thought about this course</label>
              <textarea id="course-review" value={reviewText} maxLength={2000} placeholder="What did you find useful?" onChange={(event) => setReviewText(event.target.value)} />
              <button type="button" className="button button-dark" onClick={() => rateCourse(selected, reviewStars, reviewText)}>Submit review</button>
            </section>
            {selected.ratings?.filter((rating) => rating.comment).map((rating) => <blockquote key={rating.id}>&quot;{rating.comment}&quot; <small>- {rating.user?.name || 'Learner'}, {rating.stars}/5</small></blockquote>)}
            <section className="similar-section">
              <h3>Similar courses</h3>
              <div className="similar-grid">
                {similarCourses.slice(0, 3).map((course) => (
                  <button type="button" className="similar-course" key={course.id} onClick={() => openCourse(course)}>
                    <span>{course.category} / {course.level}</span>
                    <strong>{course.title}</strong>
                    <small>{course.price ? `$${course.price}` : 'Free'} <span aria-hidden="true">-&gt;</span></small>
                  </button>
                ))}
                {!similarCourses.length && <p className="muted text-sm">No similar courses found yet.</p>}
              </div>
            </section>
            {notice && <p className="dialog-notice" role="status">{notice}</p>}
          </section>
        </div>
      )}

      {activeLesson && (
        <div className="overlay" onClick={() => setActiveLesson(null)} role="presentation">
          <section className="course-dialog lesson-dialog" role="dialog" aria-modal="true" aria-labelledby="lesson-title" onClick={(event) => event.stopPropagation()}>
            <button className="dialog-close" onClick={() => setActiveLesson(null)} aria-label="Close lesson">x</button>
            <span className="eyebrow">{activeLesson.course.title} / LESSON {activeLesson.lesson.order}</span>
            <h2 id="lesson-title">{activeLesson.lesson.title}</h2>
            <div className="lesson-content">{activeLesson.lesson.contentMd}</div>
            <button className="button button-dark" onClick={async () => { await completeLesson(activeLesson.course, activeLesson.lesson); setActiveLesson(null); }}>Mark lesson complete</button>
          </section>
        </div>
      )}
    </main>
  );
}
