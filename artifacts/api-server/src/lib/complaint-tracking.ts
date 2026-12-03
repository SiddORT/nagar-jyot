import { and, eq } from "drizzle-orm";
import { db, complaints, lightPoles } from "@workspace/db";
import { LookupComplaintResponse } from "@workspace/api-zod";

export async function readTrackedComplaint(
  credentials: { reference: string; mobile: string },
  connection: Pick<typeof db, "select"> = db,
) {
  // Select only the allowlisted fields, never a row containing private data.
  const [match] = await connection.select({
    reference: complaints.complaintCode, poleCode: lightPoles.poleCode,
    createdAt: complaints.createdAt, status: complaints.status,
  }).from(complaints).innerJoin(lightPoles, eq(complaints.poleId, lightPoles.id))
    .where(and(eq(complaints.complaintCode, credentials.reference), eq(complaints.mobile, credentials.mobile))).limit(1);
  return match ? LookupComplaintResponse.strict().parse(match) : null;
}
