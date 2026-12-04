import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Query,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiService } from './api.service';
import * as bcrypt from 'bcryptjs';

type TokenPayload = { sub: string; role: string };
type CourseText = { id: string; title: string; desc: string; category: string; level: string; tags: string[] };

@Controller()
export class ApiController {
  constructor(private readonly db: ApiService, private readonly jwt: JwtService) {}

  @Get()
  health() {
    return { ok: true, name: 'LearnSphere API' };
  }

  @Post('auth/register')
  async register(@Body() body: { email?: string; password?: string; name?: string }) {
    const email = body.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Enter a valid email address');
    }
    if (!body.password || body.password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    if (await this.db.user.findUnique({ where: { email } })) {
      throw new BadRequestException('Email already registered');
    }
    const user = await this.db.user.create({
      data: {
        email,
        name: body.name?.trim() || email.split('@')[0],
        password: await bcrypt.hash(body.password, 10),
      },
    });
    return this.issue(user);
  }

  @Post('auth/login')
  async login(@Body() body: { email?: string; password?: string }) {
    const email = body.email?.trim().toLowerCase();
    const user = email ? await this.db.user.findUnique({ where: { email } }) : null;
    if (!user || !(await bcrypt.compare(body.password || '', user.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issue(user);
  }

  private issue(user: { id: string; email: string; name: string | null; role: string }) {
    return {
      token: this.jwt.sign({ sub: user.id, role: user.role }),
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    };
  }

  private authenticate(header?: string): TokenPayload {
    try {
      if (!header?.startsWith('Bearer ')) throw new Error('Missing bearer token');
      return this.jwt.verify<TokenPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Please sign in');
    }
  }

  private async courseOrThrow(id: string) {
    const course = await this.db.course.findUnique({ where: { id } });
    if (!course) throw new NotFoundException('Course not found');
    return course;
  }

  @Get('courses')
  async courses(
    @Query('q') query = '',
    @Query('level') level?: string,
    @Query('category') category?: string,
  ) {
    const levels = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];
    if (level && !levels.includes(level.toUpperCase())) {
      throw new BadRequestException('Level must be BEGINNER, INTERMEDIATE, or ADVANCED');
    }
    return this.db.course.findMany({
      where: {
        AND: [
          query.trim()
            ? {
                OR: [
                  { title: { contains: query.trim(), mode: 'insensitive' } },
                  { desc: { contains: query.trim(), mode: 'insensitive' } },
                  { category: { contains: query.trim(), mode: 'insensitive' } },
                  { tags: { hasSome: [query.trim()] } },
                ],
              }
            : {},
          level ? { level: level.toUpperCase() as 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' } : {},
          category ? { category: { equals: category, mode: 'insensitive' } } : {},
        ],
      },
      include: {
        lessons: { orderBy: { order: 'asc' } },
        author: { select: { name: true } },
        ratings: { select: { stars: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('courses/:id')
  async course(@Param('id') id: string) {
    const course = await this.db.course.findUnique({
      where: { id },
      include: {
        lessons: { orderBy: { order: 'asc' } },
        ratings: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'desc' } },
        author: { select: { name: true } },
      },
    });
    if (!course) throw new NotFoundException('Course not found');
    return course;
  }

  @Get('courses/:id/lessons')
  async lessons(@Param('id') id: string) {
    await this.courseOrThrow(id);
    return this.db.lesson.findMany({ where: { courseId: id }, orderBy: { order: 'asc' } });
  }

  @Post('enrollments')
  async enroll(@Headers('authorization') header: string, @Body() body: { courseId?: string }) {
    const user = this.authenticate(header);
    if (!body.courseId) throw new BadRequestException('courseId is required');
    await this.courseOrThrow(body.courseId);
    return this.db.enrollment.upsert({
      where: { userId_courseId: { userId: user.sub, courseId: body.courseId } },
      create: { userId: user.sub, courseId: body.courseId },
      update: { status: 'ACTIVE' },
      include: { course: { include: { lessons: { orderBy: { order: 'asc' } } } } },
    });
  }

  @Get('enrollments/me')
  async myEnrollments(@Headers('authorization') header: string) {
    const user = this.authenticate(header);
    return this.db.enrollment.findMany({
      where: { userId: user.sub },
      include: {
        course: { include: { lessons: { orderBy: { order: 'asc' } }, ratings: true, author: { select: { name: true } } } },
        progress: true,
      },
      orderBy: { startedAt: 'desc' },
    });
  }

  @Post('interactions')
  async interaction(
    @Headers('authorization') header: string,
    @Body() body: { courseId?: string; event?: string },
  ) {
    const user = this.authenticate(header);
    if (!body.courseId) throw new BadRequestException('courseId is required');
    await this.courseOrThrow(body.courseId);
    return this.db.interaction.create({
      data: { userId: user.sub, courseId: body.courseId, event: body.event?.slice(0, 40) || 'view' },
    });
  }

  @Post('progress')
  async updateProgress(
    @Headers('authorization') header: string,
    @Body() body: { courseId?: string; lessonId?: string; completed?: boolean; secondsWatched?: number },
  ) {
    const user = this.authenticate(header);
    if (!body.courseId || !body.lessonId) throw new BadRequestException('courseId and lessonId are required');
    const [enrollment, lesson] = await Promise.all([
      this.db.enrollment.findUnique({
        where: { userId_courseId: { userId: user.sub, courseId: body.courseId } },
      }),
      this.db.lesson.findUnique({ where: { id: body.lessonId } }),
    ]);
    if (!enrollment) throw new NotFoundException('Enroll in this course first');
    if (!lesson || lesson.courseId !== body.courseId) throw new NotFoundException('Lesson not found in this course');
    const secondsWatched = Math.max(0, Math.floor(body.secondsWatched || 0));
    const progress = await this.db.progress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId: body.lessonId } },
      create: { enrollmentId: enrollment.id, lessonId: body.lessonId, secondsWatched, completed: !!body.completed },
      update: { secondsWatched, completed: !!body.completed },
    });
    if (body.completed) {
      const [lessonCount, completedCount] = await Promise.all([
        this.db.lesson.count({ where: { courseId: body.courseId } }),
        this.db.progress.count({ where: { enrollmentId: enrollment.id, completed: true } }),
      ]);
      if (lessonCount && completedCount >= lessonCount) {
        await this.db.enrollment.update({
          where: { id: enrollment.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
      }
    }
    return progress;
  }

  @Get('progress/me')
  async myProgress(@Headers('authorization') header: string) {
    const user = this.authenticate(header);
    return this.db.enrollment.findMany({
      where: { userId: user.sub },
      include: { course: { include: { lessons: true } }, progress: true },
    });
  }

  @Post('ratings')
  async rate(
    @Headers('authorization') header: string,
    @Body() body: { courseId?: string; stars?: number; comment?: string },
  ) {
    const user = this.authenticate(header);
    const stars = Number(body.stars);
    if (!body.courseId || !Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new BadRequestException('Provide a courseId and a rating from 1 to 5');
    }
    await this.courseOrThrow(body.courseId);
    return this.db.rating.upsert({
      where: { userId_courseId: { userId: user.sub, courseId: body.courseId } },
      create: { userId: user.sub, courseId: body.courseId, stars, comment: body.comment?.slice(0, 2000) },
      update: { stars, comment: body.comment?.slice(0, 2000) },
    });
  }

  @Get('wishlists/me')
  async myWishlist(@Headers('authorization') header: string) {
    const user = this.authenticate(header);
    return this.db.wishlist.findMany({
      where: { userId: user.sub },
      include: { course: { include: { lessons: true, ratings: true, author: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('wishlists')
  async wishlist(@Headers('authorization') header: string, @Body() body: { courseId?: string }) {
    const user = this.authenticate(header);
    if (!body.courseId) throw new BadRequestException('courseId is required');
    await this.courseOrThrow(body.courseId);
    return this.db.wishlist.upsert({
      where: { userId_courseId: { userId: user.sub, courseId: body.courseId } },
      create: { userId: user.sub, courseId: body.courseId },
      update: {},
    });
  }

  @Delete('wishlists/:courseId')
  async removeFromWishlist(@Headers('authorization') header: string, @Param('courseId') courseId: string) {
    const user = this.authenticate(header);
    await this.db.wishlist.deleteMany({ where: { userId: user.sub, courseId } });
    return { ok: true };
  }

  private words(course: CourseText): Set<string> {
    return new Set(
      `${course.title} ${course.desc} ${course.category} ${course.level} ${course.tags.join(' ')}`
        .toLowerCase()
        .match(/[a-z0-9]+/g) || [],
    );
  }

  private contentScore(left: CourseText, right: CourseText) {
    const leftWords = this.words(left);
    const rightWords = this.words(right);
    let shared = 0;
    for (const word of leftWords) if (rightWords.has(word)) shared += 1;
    const union = leftWords.size + rightWords.size - shared;
    const categoryBoost = left.category.toLowerCase() === right.category.toLowerCase() ? 2 : 0;
    return shared / Math.max(union, 1) + categoryBoost;
  }

  @Get('recommend/user')
  async userRecommendations(@Headers('authorization') header: string) {
    const user = this.authenticate(header);
    const [courses, enrollments, interactions, ratings, wishlists, popularity] = await Promise.all([
      this.db.course.findMany({ select: { id: true, title: true, desc: true, category: true, level: true, tags: true } }),
      this.db.enrollment.findMany({ where: { userId: user.sub }, select: { courseId: true } }),
      this.db.interaction.findMany({ where: { userId: user.sub }, select: { courseId: true, event: true } }),
      this.db.rating.findMany({ where: { userId: user.sub }, select: { courseId: true } }),
      this.db.wishlist.findMany({ where: { userId: user.sub }, select: { courseId: true } }),
      this.db.course.findMany({
        include: { _count: { select: { enrollments: true } }, ratings: { select: { stars: true } } },
      }),
    ]);
    const viewed = new Map<string, number>();
    for (const interaction of interactions) {
      viewed.set(interaction.courseId, (viewed.get(interaction.courseId) || 0) + (interaction.event === 'enroll' ? 2 : 1));
    }
    for (const item of wishlists) viewed.set(item.courseId, (viewed.get(item.courseId) || 0) + 2);
    for (const item of ratings) viewed.set(item.courseId, (viewed.get(item.courseId) || 0) + 2);
    const excluded = new Set([...enrollments.map((entry) => entry.courseId), ...viewed.keys()]);
    const history = courses.filter((course) => viewed.has(course.id) || excluded.has(course.id));
    const ranked = courses
      .filter((course) => !excluded.has(course.id))
      .map((course) => {
        const personalized = history.reduce(
          (sum, source) => sum + this.contentScore(course, source) * (viewed.get(source.id) || 1),
          0,
        );
        const stats = popularity.find((item) => item.id === course.id);
        const average = stats?.ratings.length
          ? stats.ratings.reduce((sum, rating) => sum + rating.stars, 0) / stats.ratings.length
          : 0;
        return { id: course.id, score: personalized + (stats?._count.enrollments || 0) * 0.1 + average * 0.05 };
      })
      .sort((left, right) => right.score - left.score)
      .slice(0, 8)
      .map((item) => item.id);
    return { items: ranked };
  }

  @Get('recommend/similar')
  async similarRecommendations(@Query('course_id') id: string) {
    if (!id) throw new BadRequestException('course_id is required');
    const source = await this.courseOrThrow(id);
    const courses = await this.db.course.findMany({
      where: { id: { not: id } },
      select: { id: true, title: true, desc: true, category: true, level: true, tags: true },
    });
    return {
      items: courses
        .map((course) => ({ id: course.id, score: this.contentScore(course, source) }))
        .sort((left, right) => right.score - left.score)
        .slice(0, 8)
        .map((item) => item.id),
    };
  }
}
