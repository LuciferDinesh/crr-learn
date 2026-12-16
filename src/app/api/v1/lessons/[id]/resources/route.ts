import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { canViewCourseContent } from "@/lib/rbac";
import { lmsStore } from "@/lib/lms-service";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getServerActor();
  const { id: lessonId } = await context.params;
  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId") ?? "course-cs301";

  const course = lmsStore.courses.find((c) => c.id === courseId);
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

  const lesson = course.lessons.find((l) => l.id === lessonId);
  if (!lesson) {
    return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
  }

  const content = [
    "Sir C. R. Reddy College of Engineering (Autonomous) - CRR Learn",
    `Course: ${course.code} - ${course.title}`,
    `Lesson: ${lesson.title}`,
    `Instructor: ${course.instructorName}`,
    "",
    "Summary Notes (Private Signed Resource Preview):",
    "- Review recurrence relations and optimal substructure definitions.",
    "- Practice DP state transition equations before attempting Quiz 2.",
  ].join("\n");

  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${course.code}_${lesson.id}_Notes.txt"`,
    },
  });
}
