import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

@Injectable()
export class ApiService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }

  async seed() {
    const email = 'student@example.com';
    const seedPassword = process.env.SEED_ACCOUNT_PASSWORD || randomBytes(32).toString('hex');

    let u = await this.user.findUnique({ where: { email } });

    if (!u) {
      u = await this.user.create({
        data: {
          email,
          name: 'Demo Student',
          password: await bcrypt.hash(seedPassword, 10),
          role: 'STUDENT',
        },
      });
    }

    let teacher = await this.user.findUnique({
      where: { email: 'instructor@example.com' },
    });

    if (!teacher) {
      teacher = await this.user.create({
        data: {
          email: 'instructor@example.com',
          name: 'LearnSphere Academy',
          password: await bcrypt.hash(seedPassword, 10),
          role: 'INSTRUCTOR',
        },
      });
    }

    const samples = [
      {
        title: 'Full Stack Web Development',
        desc: 'Build modern web applications from frontend to backend.',
        level: 'BEGINNER',
        tags: ['HTML', 'CSS', 'JavaScript', 'React', 'Node.js'],
      },
      {
        title: 'Python for Data Science',
        desc: 'Analyze data and build useful machine learning workflows.',
        level: 'INTERMEDIATE',
        tags: ['Python', 'Pandas', 'NumPy', 'Machine Learning'],
      },
      {
        title: 'UI/UX Design Fundamentals',
        desc: 'Design intuitive interfaces and user experiences.',
        level: 'BEGINNER',
        tags: ['Figma', 'Wireframing', 'Prototyping'],
      },
      {
        title: 'Cloud Computing with AWS',
        desc: 'Understand cloud architecture, deployment and scaling.',
        level: 'ADVANCED',
        tags: ['AWS', 'Cloud', 'DevOps'],
      },
      {
        title: 'SQL and Database Design',
        desc: 'Model relational data and write efficient SQL queries.',
        level: 'BEGINNER',
        tags: ['SQL', 'PostgreSQL', 'Database'],
      },
      {
        title: 'Practical Machine Learning',
        desc: 'Train, evaluate and deploy machine learning models.',
        level: 'ADVANCED',
        tags: ['Python', 'ML', 'AI'],
      },
    ];

    for (const sample of samples) {
      const existing = await this.course.findFirst({
        where: { title: sample.title },
      });

      if (!existing) {
        await this.course.create({
          data: {
            title: sample.title,
            subtitle: sample.desc,
            desc: sample.desc,
            level: sample.level as any,
            tags: sample.tags,
            authorId: teacher.id,
            lessons: {
              create: [
                {
                  title: 'Introduction and fundamentals',
                  order: 1,
                  durationS: 420,
                  contentMd: `## Welcome

Learn the core concepts and set up your learning environment.`,
                },
                {
                  title: 'Hands-on practice',
                  order: 2,
                  durationS: 600,
                  contentMd: `## Practice

Apply the concepts with a guided exercise.`,
                },
                {
                  title: 'Build a mini project',
                  order: 3,
                  durationS: 900,
                  contentMd: `## Project

Combine what you learned in a practical mini project.`,
                },
              ],
            },
          },
        });
      }
    }

    return u;
  }
}
