export interface CRRDepartment {
  code: string;
  name: string;
  nba: boolean;
  regulation: string;
  coursesCount: number;
  studentsCount: number;
}

export interface CRRLesson {
  id: string;
  sectionTitle: string;
  title: string;
  type: "VIDEO" | "ARTICLE" | "RESOURCE" | "QUIZ" | "ASSIGNMENT";
  duration: string;
  videoStatus: "READY" | "PROCESSING" | "UPLOAD_PENDING" | "FAILED" | "NA";
  completed?: boolean;
  isPreview?: boolean;
  resumeAt?: string;
  textContent?: string;
  resourceName?: string;
  resourceBlobUrl?: string;
  resourceMimeType?: string;
}

export interface CRRCourse {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  departmentCode: string;
  semester: string;
  instructorId: string;
  instructorName: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  status: "PUBLISHED" | "IN_REVIEW" | "DRAFT" | "CHANGES_REQUESTED" | "ARCHIVED";
  enrolledCount: number;
  avgCompletion: number;
  outcomes: string[];
  prerequisites: string[];
  lessons: CRRLesson[];
}

export const CRR_INSTITUTION = {
  name: "Sir C. R. Reddy College of Engineering",
  shortName: "CRR College of Engineering",
  status: "Autonomous · Permanently Affiliated to JNTUK, Kakinada",
  accreditation: "Approved by AICTE · NAAC & NBA Accredited (CSE, IT, ECE, EEE, Mech)",
  location: "Vatluru, Eluru, Eluru District, Andhra Pradesh – 534007",
  eapcetCode: "CRRE",
  mottoEnglish: "Quality Service & Value Based Education",
  mottoTelugu: "జ్ఞాన మొక్కటె నిలిచి వెలుగును",
  established: 1989,
  website: "https://sircrrengg.ac.in",
};

export const CRR_DEPARTMENTS: CRRDepartment[] = [
  { code: "CSE", name: "Computer Science & Engineering", nba: true, regulation: "JNTUK R23", coursesCount: 24, studentsCount: 840 },
  { code: "CSM", name: "CSE (Artificial Intelligence & Machine Learning)", nba: false, regulation: "JNTUK R23", coursesCount: 12, studentsCount: 360 },
  { code: "CAD", name: "CSE (Artificial Intelligence & Data Science)", nba: false, regulation: "JNTUK R23", coursesCount: 10, studentsCount: 300 },
  { code: "CSC", name: "CSE (Cyber Security)", nba: false, regulation: "JNTUK R23", coursesCount: 6, studentsCount: 180 },
  { code: "IT", name: "Information Technology", nba: true, regulation: "JNTUK R23", coursesCount: 14, studentsCount: 420 },
  { code: "ECE", name: "Electronics & Communication Engineering", nba: true, regulation: "JNTUK R23", coursesCount: 14, studentsCount: 600 },
  { code: "EEE", name: "Electrical & Electronics Engineering", nba: true, regulation: "JNTUK R23", coursesCount: 8, studentsCount: 280 },
  { code: "MEC", name: "Mechanical Engineering", nba: true, regulation: "JNTUK R23", coursesCount: 8, studentsCount: 240 },
  { code: "CIV", name: "Civil Engineering", nba: false, regulation: "JNTUK R23", coursesCount: 6, studentsCount: 180 },
  { code: "FED", name: "Freshman Engineering Department", nba: false, regulation: "JNTUK R23", coursesCount: 8, studentsCount: 720 },
  { code: "MBA", name: "Master of Business Administration", nba: false, regulation: "JNTUK R23", coursesCount: 6, studentsCount: 180 },
];

export const CRR_COURSES: CRRCourse[] = [
  {
    id: "course-cs301",
    code: "CS301",
    title: "Design & Analysis of Algorithms",
    subtitle: "Asymptotic analysis, greedy, divide & conquer, dynamic programming and NP-completeness",
    description:
      "Core B.Tech CSE Sem V course aligned to JNTUK R23 autonomous syllabus. Includes HD recorded lectures, complexity proofs, lab worksheets, and auto-graded quizzes.",
    departmentCode: "CSE",
    semester: "Sem V",
    instructorId: "user-teacher-1",
    instructorName: "Prof. K. Srinivas Rao",
    level: "Intermediate",
    status: "PUBLISHED",
    enrolledCount: 420,
    avgCompletion: 74,
    outcomes: [
      "Analyze recurrence relations using Master Theorem and substitution",
      "Design optimal Dynamic Programming and Greedy algorithms",
      "Identify P, NP, NP-Hard, and NP-Complete reductions",
    ],
    prerequisites: ["Data Structures (CS201)", "Discrete Mathematics"],
    lessons: [
      { id: "l-101", sectionTitle: "Unit 1: Asymptotic Notation", title: "1.1 Growth of Functions & Big-O", type: "VIDEO", duration: "18:10", videoStatus: "READY", completed: true, isPreview: true },
      { id: "l-102", sectionTitle: "Unit 1: Asymptotic Notation", title: "1.2 Master Theorem & Recurrences", type: "VIDEO", duration: "22:05", videoStatus: "READY", completed: true },
      { id: "l-103", sectionTitle: "Unit 2: Greedy & Divide-Conquer", title: "2.1 Knapsack & Huffman Coding", type: "VIDEO", duration: "24:40", videoStatus: "READY", completed: true },
      { id: "l-104", sectionTitle: "Unit 3: Dynamic Programming", title: "3.1 Optimal Substructure & Memoization", type: "VIDEO", duration: "28:40", videoStatus: "READY", completed: false, resumeAt: "14:22" },
      { id: "l-105", sectionTitle: "Unit 3: Dynamic Programming", title: "3.2 Matrix Chain Multiplication", type: "VIDEO", duration: "24:15", videoStatus: "READY", completed: false },
      { id: "l-106", sectionTitle: "Unit 3: Dynamic Programming", title: "Quiz 2: Dynamic Programming", type: "QUIZ", duration: "20 min · 10 Qs", videoStatus: "NA", completed: false },
      { id: "l-107", sectionTitle: "Unit 3: Dynamic Programming", title: "Assignment 2: DP Lab Implementation", type: "ASSIGNMENT", duration: "25 Marks", videoStatus: "NA", completed: false },
    ],
  },
  {
    id: "course-cs304",
    code: "CS304",
    title: "Database Management Systems",
    subtitle: "Relational algebra, SQL, normalization, transactions & concurrency control",
    description:
      "Comprehensive PostgreSQL and relational theory course for B.Tech CSE & IT students with real ER modeling and ACID recovery labs.",
    departmentCode: "CSE",
    semester: "Sem V",
    instructorId: "user-teacher-2",
    instructorName: "Dr. B. Anitha",
    level: "Intermediate",
    status: "PUBLISHED",
    enrolledCount: 395,
    avgCompletion: 82,
    outcomes: [
      "Convert ER diagrams to BCNF relational schemas",
      "Write complex analytical SQL queries and indexes",
      "Verify serializability and two-phase locking schedules",
    ],
    prerequisites: ["Discrete Structures"],
    lessons: [
      { id: "l-201", sectionTitle: "Unit 1: ER Modeling", title: "1.1 Relational Model & Keys", type: "VIDEO", duration: "19:30", videoStatus: "READY", completed: true, isPreview: true },
      { id: "l-202", sectionTitle: "Unit 2: SQL & Normalization", title: "2.1 3NF and BCNF Decomposition", type: "VIDEO", duration: "26:10", videoStatus: "READY", completed: true },
      { id: "l-203", sectionTitle: "Unit 2: SQL & Normalization", title: "Quiz 2: Normalization", type: "QUIZ", duration: "15 min · 10 Qs", videoStatus: "NA", completed: false },
    ],
  },
  {
    id: "course-ai302",
    code: "AI302",
    title: "Machine Learning Foundations",
    subtitle: "Supervised, unsupervised learning, gradient descent & model evaluation",
    description:
      "Designed for CSM (AI&ML) and CAD (AI&DS) cohorts covering regression, decision trees, SVMs, and scikit-learn pipelines.",
    departmentCode: "CSM",
    semester: "Sem VI",
    instructorId: "user-teacher-3",
    instructorName: "Dr. P. Lakshmi Devi",
    level: "Intermediate",
    status: "PUBLISHED",
    enrolledCount: 280,
    avgCompletion: 61,
    outcomes: [
      "Implement linear & logistic regression from scratch",
      "Prevent overfitting using cross-validation and regularization",
    ],
    prerequisites: ["Probability & Statistics", "Python Programming"],
    lessons: [
      { id: "l-301", sectionTitle: "Unit 1: Foundations", title: "1.1 Bias-Variance Tradeoff", type: "VIDEO", duration: "20:00", videoStatus: "READY", completed: true, isPreview: true },
      { id: "l-302", sectionTitle: "Unit 2: Classification", title: "2.1 Logistic Regression & ROC", type: "VIDEO", duration: "25:15", videoStatus: "READY", completed: false, resumeAt: "08:45" },
    ],
  },
  {
    id: "course-ec402",
    code: "EC402",
    title: "VLSI Design & Embedded RTOS",
    subtitle: "CMOS logic, Verilog HDL synthesis, and real-time scheduling",
    description:
      "NBA-aligned ECE core course covering CMOS scaling, timing closure, and FreeRTOS task synchronization.",
    departmentCode: "ECE",
    semester: "Sem VI",
    instructorId: "user-teacher-4",
    instructorName: "Prof. M. Narasimha Rao",
    level: "Advanced",
    status: "PUBLISHED",
    enrolledCount: 215,
    avgCompletion: 79,
    outcomes: ["Synthesize combinational & sequential circuits in Verilog", "Design static CMOS gates"],
    prerequisites: ["Digital Logic Design"],
    lessons: [
      { id: "l-401", sectionTitle: "Unit 1: CMOS Basics", title: "1.1 Inverter Voltage Transfer Curve", type: "VIDEO", duration: "23:10", videoStatus: "READY", completed: true, isPreview: true },
    ],
  },
  {
    id: "course-cs308",
    code: "CS308",
    title: "Compiler Design (JNTUK R23)",
    subtitle: "Lexical analysis, LL(1)/LR(1) parsing, syntax-directed translation & code optimization",
    description:
      "Submitted by Dept. of CSE for College Admin moderation. All 14 video lessons transcoded and verified.",
    departmentCode: "CSE",
    semester: "Sem VI",
    instructorId: "user-teacher-1",
    instructorName: "Prof. K. Srinivas Rao",
    level: "Advanced",
    status: "IN_REVIEW",
    enrolledCount: 0,
    avgCompletion: 0,
    outcomes: ["Construct DFA scanners and LR(1) parsers", "Generate three-address intermediate code"],
    prerequisites: ["Theory of Computation"],
    lessons: [
      { id: "l-501", sectionTitle: "Unit 1: Lexical Analysis", title: "1.1 Finite Automata to Scanners", type: "VIDEO", duration: "21:40", videoStatus: "READY" },
      { id: "l-502", sectionTitle: "Unit 2: Parsing", title: "2.1 Shift-Reduce & SLR(1) Tables", type: "VIDEO", duration: "26:50", videoStatus: "READY" },
    ],
  },
  {
    id: "course-cs401",
    code: "CS401",
    title: "Distributed Systems & Cloud Architecture",
    subtitle: "Lamport clocks, Raft consensus, replication and fault tolerance",
    description:
      "Draft course currently under faculty authoring. Lesson 1.2 is transcoding via managed video provider.",
    departmentCode: "CSE",
    semester: "Sem VII",
    instructorId: "user-teacher-1",
    instructorName: "Prof. K. Srinivas Rao",
    level: "Advanced",
    status: "DRAFT",
    enrolledCount: 0,
    avgCompletion: 0,
    outcomes: ["Reason about vector clocks and causal ordering", "Implement leader election in Raft"],
    prerequisites: ["Operating Systems", "Computer Networks"],
    lessons: [
      { id: "l-601", sectionTitle: "Unit 1: Logical Clocks", title: "1.1 Lamport Timestamps", type: "VIDEO", duration: "18:20", videoStatus: "READY" },
      { id: "l-602", sectionTitle: "Unit 1: Logical Clocks", title: "1.2 Vector Clocks & Causality", type: "VIDEO", duration: "21:10", videoStatus: "PROCESSING" },
      { id: "l-603", sectionTitle: "Unit 2: Consensus", title: "2.1 Raft Leader Election", type: "VIDEO", duration: "24:00", videoStatus: "UPLOAD_PENDING" },
    ],
  },
];

export const SYNTHETIC_CERTIFICATES = [
  {
    verificationCode: "CRRE-2026-CS301-0842",
    studentName: "Dinesh Kumar Gosala",
    rollNo: "22B81A0512",
    department: "Computer Science & Engineering (CSE)",
    courseCode: "CS301",
    courseTitle: "Design & Analysis of Algorithms",
    instructorName: "Prof. K. Srinivas Rao",
    issuedAt: "15 Dec 2026",
    status: "VALID",
  },
  {
    verificationCode: "CRRE-2026-CS201-0411",
    studentName: "Dinesh Kumar Gosala",
    rollNo: "22B81A0512",
    department: "Computer Science & Engineering (CSE)",
    courseCode: "CS201",
    courseTitle: "Data Structures & Algorithms in C++",
    instructorName: "Dr. B. Anitha",
    issuedAt: "18 Oct 2026",
    status: "VALID",
  },
];
