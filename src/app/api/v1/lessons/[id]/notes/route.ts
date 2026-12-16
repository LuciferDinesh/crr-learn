import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

const createNoteSchema = z.object({
  timestampLabel: z.string().trim().min(1).max(20).default("00:00"),
  content: z.string().trim().min(2).max(1000),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getServerActor();
  if (!actor.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: lessonId } = await context.params;

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().learnerNote.findMany({
      where: { userId: actor.userId, lessonId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      items: rows.map((n) => ({
        id: n.id,
        userId: n.userId,
        lessonId: n.lessonId,
        timestampLabel: n.timestampLabel,
        content: n.content,
        createdAt: n.createdAt.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.notes.filter(
    (n) => n.userId === actor.userId && n.lessonId === lessonId,
  );
  return NextResponse.json({ items });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getServerActor();
  if (!actor.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: lessonId } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = createNoteSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid note payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (isDatabaseConfigured()) {
    const created = await getPrisma().learnerNote.create({
      data: {
        userId: actor.userId,
        lessonId,
        timestampLabel: parsed.data.timestampLabel,
        content: parsed.data.content,
      },
    });
    return NextResponse.json(
      {
        note: {
          id: created.id,
          userId: created.userId,
          lessonId: created.lessonId,
          timestampLabel: created.timestampLabel,
          content: created.content,
          createdAt: created.createdAt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const matchingCourse = lmsStore.courses.find((c) => c.lessons.some((l) => l.id === lessonId));
  if (
    matchingCourse &&
    !canViewCourseContent(actor, {
      courseId: matchingCourse.id,
      departmentCode: matchingCourse.departmentCode,
      status: matchingCourse.status,
      instructorIds: [matchingCourse.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden: not enrolled in this course" }, { status: 403 });
  }
  const note = {
    id: `note_${crypto.randomBytes(4).toString("hex")}`,
    userId: actor.userId,
    lessonId,
    timestampLabel: parsed.data.timestampLabel,
    content: parsed.data.content,
    createdAt: new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
  };
  lmsStore.notes.unshift(note);
  await saveFallbackState();
  return NextResponse.json({ note }, { status: 201 });
}
