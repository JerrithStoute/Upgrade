import { Readable } from "stream";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jobExport } from "@/lib/job-export";
import { logSecurity } from "@/lib/security-log";

/** A job's ⋯ → "Download job data": everything on the job in one ZIP. Admins only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (user.role !== "ADMIN") return new NextResponse("Only admins can download a job's data.", { status: 403 });
  const { id } = await params;
  const project = await db.project.findUnique({ where: { id }, select: { id: true, number: true, name: true } });
  if (!project) return new NextResponse("Job not found", { status: 404 });
  const { zip, filename } = await jobExport(project.id);
  await logSecurity(user, "export", `downloaded the data for job #${project.number} ${project.name}`);
  return new NextResponse(Readable.toWeb(zip) as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
