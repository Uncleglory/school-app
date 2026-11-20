import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { auth } from "@/auth";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const session = await auth();
        const role = session?.user?.role;

        if (!session?.user) {
          throw new Error("You are not allowed to upload files.");
        }

        // Exam question pictures are a separate, administrator-only upload
        // scope. Keep the existing Materials and Learning Library permissions
        // unchanged for their established users.
        if (pathname.startsWith("exam-questions/")) {
          if (role !== "ADMIN") {
            throw new Error("Only an administrator can upload exam question pictures.");
          }
          // Allow picture uploads only for the six approved lower classes.
          // Class folders use compact lowercase slugs, followed by a subject
          // folder (for example: nursery2-numberwork/).
          const isApprovedLowerClassPath =
            /^exam-questions\/(creche|kg1|kg2|nursery1|nursery2|nursery3)-[a-z0-9][a-z0-9/_-]*$/.test(pathname) &&
            !pathname.split("/").some((segment) => segment === "." || segment === "..");

          if (!isApprovedLowerClassPath) {
            throw new Error("This exam-question upload location is not permitted.");
          }

          return {
            allowedContentTypes: ["image/*"],
            maximumSizeInBytes: 8 * 1024 * 1024,
            addRandomSuffix: true,
          };
        }

        if (!["ADMIN", "MANAGER", "TEACHER"].includes(role ?? "")) {
          throw new Error("You are not allowed to upload files.");
        }

        return {
          allowedContentTypes: [
            "video/*",
            "audio/*",
            "image/*",
            "application/pdf",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.ms-powerpoint",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "text/plain",
            "application/zip",
          ],
          maximumSizeInBytes: 1024 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // The file URL is saved with its record after the admin submits.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 400 }
    );
  }
}
