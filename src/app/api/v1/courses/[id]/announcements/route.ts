import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, canViewCourseContent } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(2000),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getServerActor();
  const { id: courseId } = await context.params;
  const course = await getCourseRecord(courseId);
  if (
    !course ||
    !canViewCourseContent(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().announcement.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      items: rows.map((a) => ({
        id: a.id,
        courseId,
        authorName: course.instructorName,
        title: a.title,
        body: a.body,
        createdAt: a.createdAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.announcements.filter((a) => a.courseId === courseId);
  return NextResponse.json({ items });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getServerActor();
  const { id: courseId } = await context.params;
  const course = await getCourseRecord(courseId);
  if (
    !course ||
    !canEditCourse(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid announcement payload" }, { status: 400 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const created = await prisma.announcement.create({
      data: { courseId, title: parsed.data.title, body: parsed.data.body },
    });
    const enrolled = await prisma.courseEnrollment.findMany({
      where: { courseId, revokedAt: null },
      select: { userId: true },
    });
    if (enrolled.length > 0) {
      await prisma.notificationRecipient.createMany({
        data: enrolled.map((e) => ({
          userId: e.userId,
          tag: "ANNOUNCEMENT",
          message: `${course.code}: ${parsed.data.title}`,
        })),
      });
    }
    return NextResponse.json(
      {
        announcement: {
          id: created.id,
          courseId,
          authorName: actor.fullName,
          title: created.title,
          body: created.body,
          createdAt: "Just now",
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const announcement = {
    id: `ann_${crypto.randomBytes(4).toString("hex")}`,
    courseId,
    authorName: actor.fullName,
    title: parsed.data.title,
    body: parsed.data.body,
    createdAt: "Just now",
  };
  lmsStore.announcements.unshift(announcement);

  for (const [userId, enrolledSet] of lmsStore.enrollments.entries()) {
    if (enrolledSet.has(courseId)) {
      lmsStore.notifications.unshift({
        id: `notif_${crypto.randomBytes(3).toString("hex")}`,
        userId,
        tag: "ANNOUNCEMENT",
        message: `${course.code}: ${announcement.title}`,
        timeLabel: "Just now",
        read: false,
      });
    }
  }
  await saveFallbackState();

  return NextResponse.json({ announcement }, { status: 201 });
}
