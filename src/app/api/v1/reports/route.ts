import { NextResponse } from "next/server";
import { getServerActor } from "@/lib/auth";
import { hasAnyRole } from "@/lib/rbac";
import { CRR_DEPARTMENTS } from "@/data/crr-demo-store";
import { lmsStore } from "@/lib/lms-service";
import { getPrisma, isDatabaseConfigured } from "@/lib/db";
import { ensureFallbackStateLoaded } from "@/lib/fallback-state";
import { escapeCsvCell } from "@/lib/security";

export async function GET(req: Request) {
  const actor = await getServerActor();
  if (!hasAnyRole(actor, ["TEACHER", "COORDINATOR", "COLLEGE_ADMIN", "SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format");

  let rows: Array<{
    departmentCode: string;
    departmentName: string;
    nbaAccredited: boolean;
    publishedCourses: number;
    totalEnrollments: number;
  }>;

  if (isDatabaseConfigured()) {
    const prisma = getPrisma();
    const depts = await prisma.department.findMany({
      include: {
        courses: {
          include: { _count: { select: { enrollments: true } } },
        },
      },
      orderBy: { code: "asc" },
    });
    rows = depts.map((d) => ({
      departmentCode: d.code,
      departmentName: d.name,
      nbaAccredited: d.nbaStatus,
      publishedCourses: d.courses.filter((c) => c.status === "PUBLISHED").length,
      totalEnrollments: d.courses.reduce((sum, c) => sum + c._count.enrollments, 0),
    }));
  } else {
    await ensureFallbackStateLoaded();
    rows = CRR_DEPARTMENTS.map((dept) => {
      const deptCourses = lmsStore.courses.filter((c) => c.departmentCode === dept.code);
      const enrolled = deptCourses.reduce((sum, c) => sum + c.enrolledCount, 0);
      return {
        departmentCode: dept.code,
        departmentName: dept.name,
        nbaAccredited: dept.nba,
        publishedCourses: deptCourses.filter((c) => c.status === "PUBLISHED").length,
        totalEnrollments: enrolled,
      };
    });
  }

  if (format === "csv") {
    const header = "departmentCode,departmentName,nbaAccredited,publishedCourses,totalEnrollments";
    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.departmentCode),
        escapeCsvCell(r.departmentName),
        escapeCsvCell(r.nbaAccredited),
        escapeCsvCell(r.publishedCourses),
        escapeCsvCell(r.totalEnrollments),
      ].join(","),
    );
    return new NextResponse([header, ...lines].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="crr-learn-department-report.csv"',
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return NextResponse.json({ items: rows });
}
