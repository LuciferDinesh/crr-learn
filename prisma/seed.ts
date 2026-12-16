import { PrismaClient, RoleType, CourseStatus, LessonType, VideoAssetStatus } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

async function main() {
  const isProd = process.env.NODE_ENV === "production";
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "principal@sircrrengg.ac.in").toLowerCase();
  const adminName = process.env.SEED_ADMIN_NAME || "Dr. K. Ramesh";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || (isProd ? "" : "CrrAdmin@2026");

  if (!adminPassword) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be provided when running prisma seed in production.",
    );
  }

  const departments = [
    { code: "CSE", name: "Computer Science & Engineering", nbaStatus: true },
    { code: "CSM", name: "CSE (Artificial Intelligence & Machine Learning)", nbaStatus: false },
    { code: "CAD", name: "CSE (Artificial Intelligence & Data Science)", nbaStatus: false },
    { code: "CSC", name: "CSE (Cyber Security)", nbaStatus: false },
    { code: "IT", name: "Information Technology", nbaStatus: true },
    { code: "ECE", name: "Electronics & Communication Engineering", nbaStatus: true },
    { code: "EEE", name: "Electrical & Electronics Engineering", nbaStatus: true },
    { code: "MEC", name: "Mechanical Engineering", nbaStatus: true },
    { code: "CIV", name: "Civil Engineering", nbaStatus: false },
    { code: "FED", name: "Freshman Engineering Department", nbaStatus: false },
    { code: "MBA", name: "Master of Business Administration", nbaStatus: false },
  ];

  for (const d of departments) {
    await prisma.department.upsert({
      where: { code: d.code },
      update: d,
      create: d,
    });
  }

  const categories = [
    { slug: "core-engineering", name: "Core Engineering (JNTUK R23)" },
    { slug: "ai-data-science", name: "AI, ML & Data Science" },
    { slug: "systems-cloud", name: "Systems & Cloud Architecture" },
    { slug: "management", name: "Management & Professional Skills" },
  ];

  for (const cat of categories) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: cat,
      create: cat,
    });
  }

  await prisma.platformSetting.upsert({
    where: { id: "singleton" },
    update: {},
    create: {
      id: "singleton",
      requireAdminApproval: true,
      videoProvider: "CRR Native Stream",
      signedPlaybackTtlMinutes: 15,
      retentionAcademicYears: 5,
      certificateSignatory: "Principal & HOD, Sir C. R. Reddy College of Engineering",
    },
  });

  const cse = await prisma.department.findUniqueOrThrow({ where: { code: "CSE" } });

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: { fullName: adminName, passwordHash: hashPassword(adminPassword), mfaEnabled: false },
    create: {
      email: adminEmail,
      fullName: adminName,
      rollOrEmpId: "EMP-ADM-001",
      passwordHash: hashPassword(adminPassword),
      departmentId: cse.id,
      mfaEnabled: false,
      roles: { create: [{ role: RoleType.COLLEGE_ADMIN }] },
    },
  });

  if (!isProd) {
    const csm = await prisma.department.findUniqueOrThrow({ where: { code: "CSM" } });

    const teacher = await prisma.user.upsert({
      where: { email: "ksrinivas@sircrrengg.ac.in" },
      update: { passwordHash: hashPassword("CrrTeacher@2026"), mfaEnabled: false },
      create: {
        email: "ksrinivas@sircrrengg.ac.in",
        fullName: "Prof. K. Srinivas Rao",
        rollOrEmpId: "EMP-CSE-014",
        passwordHash: hashPassword("CrrTeacher@2026"),
        departmentId: cse.id,
        mfaEnabled: false,
        roles: { create: [{ role: RoleType.TEACHER }] },
      },
    });

    await prisma.user.upsert({
      where: { email: "plakshmi@sircrrengg.ac.in" },
      update: { passwordHash: hashPassword("CrrCoord@2026"), mfaEnabled: false },
      create: {
        email: "plakshmi@sircrrengg.ac.in",
        fullName: "Dr. P. Lakshmi Devi",
        rollOrEmpId: "EMP-CSM-003",
        passwordHash: hashPassword("CrrCoord@2026"),
        departmentId: csm.id,
        mfaEnabled: false,
        roles: { create: [{ role: RoleType.COORDINATOR }] },
      },
    });

    const student = await prisma.user.upsert({
      where: { email: "22b81a0512@sircrrengg.ac.in" },
      update: { passwordHash: hashPassword("CrrStudent@2026") },
      create: {
        email: "22b81a0512@sircrrengg.ac.in",
        fullName: "Dinesh Kumar Gosala",
        rollOrEmpId: "22B81A0512",
        passwordHash: hashPassword("CrrStudent@2026"),
        departmentId: cse.id,
        roles: { create: [{ role: RoleType.STUDENT }] },
      },
    });

    const course = await prisma.course.upsert({
      where: { code: "CS301" },
      update: {},
      create: {
        code: "CS301",
        title: "Design & Analysis of Algorithms",
        subtitle: "Asymptotic analysis, greedy, divide & conquer, dynamic programming",
        description: "Core B.Tech CSE Sem V course aligned to JNTUK R23 autonomous syllabus.",
        outcomes: ["Analyze recurrence relations", "Design Dynamic Programming algorithms"],
        prerequisites: ["Data Structures (CS201)"],
        status: CourseStatus.PUBLISHED,
        departmentId: cse.id,
        publishedAt: new Date(),
        instructors: { create: [{ userId: teacher.id, isPrimary: true }] },
        enrollments: { create: [{ userId: student.id }] },
        sections: {
          create: [
            {
              title: "Unit 1: Asymptotic Notation",
              position: 1,
              lessons: {
                create: [
                  {
                    title: "Growth of Functions & Big-O",
                    type: LessonType.VIDEO,
                    position: 1,
                    isPreview: true,
                    durationS: 1090,
                    videoAsset: {
                      create: {
                        provider: "crr-native",
                        providerAssetId: "demo_asset_cs301_1",
                        playbackId: "demo_pb_cs301_1",
                        status: VideoAssetStatus.READY,
                        durationS: 1090,
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    });

    await prisma.certificate.upsert({
      where: { verificationCode: "CRRE-2026-CS301-0842" },
      update: {},
      create: {
        userId: student.id,
        courseId: course.id,
        verificationCode: "CRRE-2026-CS301-0842",
      },
    });
  }

  console.log(`Seeded CRR Learn database (Admin: ${adminEmail}, mode: ${isProd ? "production" : "demo"}).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
