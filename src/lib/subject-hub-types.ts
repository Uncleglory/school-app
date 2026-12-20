export type HubClass = {
  classId: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null;
};

export type HubMaterial = {
  id: string;
  title: string;
  description: string | null;
  content: string | null;
  type: "NOTE" | "ASSIGNMENT" | "SLIDE" | "PAST_PAPER" | "VIDEO" | "OTHER";
  fileUrl: string;
  classId: string | null;
  visibleToStudents: boolean;
  createdAt: string;
  uploadedBy: string;
};

export type HubPaper = {
  examId: string;
  examName: string;
  termName: string | null;
  yearName: string | null;
  classId: string;
  objective: number;
  theory: number;
  totalMarks: number;
  released: boolean;
  releasedAt: string | null;
};

export type SubjectHubData = {
  canManage: boolean;
  subject: { id: string; name: string; code: string };
  classes: HubClass[];
  materials: HubMaterial[];
  papers: HubPaper[];
};
