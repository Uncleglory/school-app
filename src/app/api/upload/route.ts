import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { auth } from "@/auth";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        // This route is shared by the Materials page (teachers) and the
        // Learning Library (admin). Saving a Learning Library item is still
        // admin-only (enforced in the library server actions), so allowing
        // teachers here only lets them upload their own class materials.
        const session = await auth();
        if (
          !session?.user ||
          !["ADMIN", "MANAGER", "TEACHER"].includes(session.user.role)
        ) {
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
        // The file URL is saved with the library record after the admin submits.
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
