import crypto from "crypto";
import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canEditCourse, hasAnyRole } from "@/lib/rbac";
import { createAssignmentSchema } from "@/lib/validation";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { getCourseRecord } from "@/lib/repository";
import { ensureFallbackStateLoaded, saveFallbackState } from "@/lib/fallback-state";

export async function GET() {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const rows = await getPrisma().assignment.findMany({
      include: {
        lesson: {
          include: {
            section: {
              include: { course: { include: { department: true, instructors: true } } },
            },
          },
        },
      },
    });
    const scopedRows = rows.filter((a) => {
      const c = a.lesson.section.course;
      return canEditCourse(actor, {
        courseId: c.id,
        departmentCode: c.department.code,
        status: c.status,
        instructorIds: c.instructors.map((i) => i.userId),
      });
    });
    return NextResponse.json({
      items: scopedRows.map((a) => ({
        id: a.id,
        courseId: a.lesson.section.courseId,
        title: a.title,
        instructions: a.instructions,
        allowedExts: a.allowedExts,
        maxSizeMb: a.maxSizeMb,
        maxMarks: a.maxMarks,
        dueAt: a.dueAt?.toLocaleDateString("en-GB") ?? "TBD",
        latePolicy: "10% penalty/day up to 48 hrs",
      })),
    });
  }

  await ensureFallbackStateLoaded();
  const items = lmsStore.assignments.filter((a) => {
    const crs = lmsStore.courses.find((c) => c.id === a.courseId);
    if (!crs) return false;
    return canEditCourse(actor, {
      courseId: crs.id,
      departmentCode: crs.departmentCode,
      status: crs.status,
      instructorIds: [crs.instructorId],
    });
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const actor = await getServerActor();
  const body = await req.json().catch(() => null);
  const parsed = createAssignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid assignment payload", requestId, details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const course = await getCourseRecord(parsed.data.courseId);
  if (
    !course ||
    !canEditCourse(actor, {
      courseId: course.id,
      departmentCode: course.departmentCode,
      status: course.status,
      instructorIds: [course.instructorId],
    })
  ) {
    return NextResponse.json({ error: "Forbidden", requestId }, { status: 403 });
  }

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    let section = await prisma.courseSection.findFirst({
      where: { courseId: course.id },
      orderBy: { position: "asc" },
    });
    if (!section) {
      section = await prisma.courseSection.create({
        data: { courseId: course.id, title: "Assignments & Labs", position: 1 },
      });
    }
    const lessonCount = await prisma.lesson.count({ where: { sectionId: section.id } });
    const lesson = await prisma.lesson.create({
      data: {
        sectionId: section.id,
        title: parsed.data.title,
        type: "ASSIGNMENT",
        position: lessonCount + 1,
        durationS: 0,
      },
    });
    const parsedDue = new Date(parsed.data.dueAt);
    const created = await prisma.assignment.create({
      data: {
        lessonId: lesson.id,
        title: parsed.data.title,
        instructions: parsed.data.instructions,
        maxMarks: parsed.data.maxMarks,
        maxSizeMb: parsed.data.maxSizeMb,
        allowedExts: [".pdf", ".zip"],
        ...(Number.isNaN(parsedDue.getTime()) ? {} : { dueAt: parsedDue }),
      },
    });
    return NextResponse.json(
      {
        requestId,
        assignment: {
          id: created.id,
          courseId: course.id,
          title: created.title,
          instructions: created.instructions,
          maxMarks: created.maxMarks,
          maxSizeMb: created.maxSizeMb,
          allowedExts: created.allowedExts,
          dueAt: parsed.data.dueAt,
          latePolicy: parsed.data.latePolicy,
        },
      },
      { status: 201 },
    );
  }

  await ensureFallbackStateLoaded(true);
  const assignment = {
    id: `asg-${crypto.randomBytes(4).toString("hex")}`,
    ...parsed.data,
    allowedExts: [".pdf", ".zip"],
  };
  lmsStore.assignments.push(assignment);
  await saveFallbackState();
  return NextResponse.json({ requestId, assignment }, { status: 201 });
}
