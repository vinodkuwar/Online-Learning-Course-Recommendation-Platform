import { PrismaClient, Level } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

const db = new PrismaClient();

const lessons = [
  { title: 'Get oriented', order: 1, durationS: 420, contentMd: 'Understand the tools, concepts, and outcomes for this course.' },
  { title: 'Build your foundations', order: 2, durationS: 600, contentMd: 'Work through a guided exercise that puts the core ideas into practice.' },
  { title: 'Create a practical project', order: 3, durationS: 900, contentMd: 'Apply your new skills in a small project and review what you have learned.' },
];

const courses: Array<{
  title: string;
  subtitle: string;
  desc: string;
  category: string;
  level: Level;
  price: number;
  tags: string[];
}> = [
  {
    title: 'Full Stack Web Development',
    subtitle: 'Build modern web applications from the first component to deployment.',
    desc: 'Learn HTML, CSS, JavaScript, React, Node.js, and REST APIs while building a responsive portfolio project.',
    category: 'Web Development',
    level: 'BEGINNER',
    price: 39,
    tags: ['HTML', 'CSS', 'JavaScript', 'React', 'Node.js'],
  },
  {
    title: 'Python for Data Science',
    subtitle: 'Turn raw datasets into clear, useful insights.',
    desc: 'Explore Python, Pandas, NumPy, data visualization, and practical analysis workflows using real-world datasets.',
    category: 'Data Science',
    level: 'INTERMEDIATE',
    price: 49,
    tags: ['Python', 'Pandas', 'NumPy', 'Data Analysis'],
  },
  {
    title: 'UI/UX Design Fundamentals',
    subtitle: 'Design thoughtful digital experiences people enjoy using.',
    desc: 'Practice user research, wireframing, visual hierarchy, prototyping, and usability testing with Figma.',
    category: 'Design',
    level: 'BEGINNER',
    price: 29,
    tags: ['Figma', 'Wireframing', 'Prototyping', 'User Research'],
  },
  {
    title: 'Cloud Computing with AWS',
    subtitle: 'Deploy resilient, secure applications in the cloud.',
    desc: 'Understand core AWS services, cloud networking, infrastructure concepts, deployment, and cost-aware architecture.',
    category: 'Cloud & DevOps',
    level: 'ADVANCED',
    price: 59,
    tags: ['AWS', 'Cloud', 'DevOps', 'Deployment'],
  },
  {
    title: 'SQL and Database Design',
    subtitle: 'Model data cleanly and query it with confidence.',
    desc: 'Learn relational modeling, PostgreSQL, joins, indexes, transactions, and the fundamentals of reliable database design.',
    category: 'Data Science',
    level: 'BEGINNER',
    price: 35,
    tags: ['SQL', 'PostgreSQL', 'Database', 'Data Modeling'],
  },
  {
    title: 'Practical Machine Learning',
    subtitle: 'Train, evaluate, and improve useful machine learning models.',
    desc: 'Build a practical understanding of feature preparation, supervised learning, model evaluation, and responsible deployment.',
    category: 'Data Science',
    level: 'ADVANCED',
    price: 69,
    tags: ['Python', 'Machine Learning', 'AI', 'Model Evaluation'],
  },
];

async function main() {
  const seedPassword = process.env.SEED_ACCOUNT_PASSWORD || randomBytes(32).toString('hex');
  const teacher = await db.user.upsert({
    where: { email: 'instructor@example.com' },
    update: { name: 'LearnSphere Academy' },
    create: {
      email: 'instructor@example.com',
      name: 'LearnSphere Academy',
      password: await bcrypt.hash(seedPassword, 10),
      role: 'INSTRUCTOR',
    },
  });

  await db.user.upsert({
    where: { email: 'student@example.com' },
    update: {},
    create: {
      email: 'student@example.com',
      name: 'Demo Student',
      password: await bcrypt.hash(seedPassword, 10),
    },
  });

  for (const course of courses) {
    const id = `seed-${course.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    await db.course.upsert({
      where: { id },
      update: {
        ...course,
        authorId: teacher.id,
        lessons: { deleteMany: {}, create: lessons },
      },
      create: {
        id,
        ...course,
        authorId: teacher.id,
        lessons: { create: lessons },
      },
    });
  }

  const redundantSeeds = await db.course.findMany({
    where: { id: { startsWith: 'seed-course-' } },
    include: { _count: { select: { enrollments: true, ratings: true, wishlists: true, interactions: true, quizzes: true } } },
  });
  for (const course of redundantSeeds) {
    const counts = course._count;
    if (counts.enrollments || counts.ratings || counts.wishlists || counts.interactions || counts.quizzes) {
      throw new Error(`Cannot remove duplicate seed course "${course.title}" because it has learner activity`);
    }
    await db.course.delete({ where: { id: course.id } });
  }
}

main()
  .catch((error) => {
    console.error('Course seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
