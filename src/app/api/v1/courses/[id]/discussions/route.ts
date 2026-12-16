import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, canViewCourseContent } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

const postThreadSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(2000),
});

const replySchema = z.object({
  threadId: z.string().min(1),
  reply: z.string().trim().min(3).max(2000),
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
    const rows = await getPrisma().discussionThread.findMany({
      where: { courseId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      items: rows.map((d) => ({
        id: d.id,
        courseId: d.courseId,
        authorName: d.authorName,
        authorRole: "STUDENT",
        title: d.title,
        body: d.body,
        reply: d.reply ?? undefined,
        createdAt: d.createdAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.discussions.filter((d) => d.courseId === courseId);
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
    !canViewCourseContent(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = postThreadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid question payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (isDatabaseConfigured()) {
    const created = await getPrisma().discussionThread.create({
      data: {
        courseId,
        authorId: actor.userId,
        authorName: actor.fullName,
        title: parsed.data.title,
        body: parsed.data.body,
      },
    });
    return NextResponse.json(
      {
        thread: {
          id: created.id,
          courseId,
          authorName: created.authorName,
          authorRole: actor.roles[0] ?? "STUDENT",
          title: created.title,
          body: created.body,
          createdAt: "Just now",
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const thread = {
    id: `disc_${crypto.randomBytes(4).toString("hex")}`,
    courseId,
    authorName: actor.fullName,
    authorRole: actor.roles[0] ?? "STUDENT",
    title: parsed.data.title,
    body: parsed.data.body,
    createdAt: "Just now",
  };
  lmsStore.discussions.unshift(thread);
  await saveFallbackState();
  return NextResponse.json({ thread }, { status: 201 });
}

export async function PATCH(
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
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reply payload" }, { status: 400 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.discussionThread.findUnique({
      where: { id: parsed.data.threadId },
    });
    if (!existing || existing.courseId !== courseId) {
      return NextResponse.json({ error: "Discussion thread not found" }, { status: 404 });
    }
    const updated = await prisma.discussionThread.update({
      where: { id: existing.id },
      data: { reply: `${actor.fullName}: ${parsed.data.reply}` },
    });
    return NextResponse.json({
      thread: {
        id: updated.id,
        courseId: updated.courseId,
        authorName: updated.authorName,
        title: updated.title,
        body: updated.body,
        reply: updated.reply,
      },
    });
  }

  await ensureFallbackStateLoaded(true);
  const thread = lmsStore.discussions.find(
    (d) => d.id === parsed.data.threadId && d.courseId === courseId,
  );
  if (!thread) {
    return NextResponse.json({ error: "Discussion thread not found" }, { status: 404 });
  }

  thread.reply = `${actor.fullName}: ${parsed.data.reply}`;
  await saveFallbackState();
  return NextResponse.json({ thread });
}
