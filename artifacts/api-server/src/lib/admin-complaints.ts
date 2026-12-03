import { eq } from "drizzle-orm";
import { db, complaints, complaintAttachments, complaintHistory, lightPoles } from "@workspace/db";
import { UpdateAdminComplaintBody, GetAdminComplaintResponse } from "@workspace/api-zod";
import { ComplaintError } from "./complaint-validation";

// Configuration, not workforce management or a new team table.
export const maintenanceTeams = [
  "Electrical Maintenance Team A", "Electrical Maintenance Team B", "Emergency Response Team",
] as const;
export const complaintStatuses = ["Open", "In Progress", "Resolved"] as const;
export const transitions: Record<string, readonly string[]> = {
  Open: ["In Progress", "Resolved"], "In Progress": ["Open", "Resolved"], Resolved: ["Open"],
};
export const complaintRowSelection = {
  reference: complaints.complaintCode, poleCode: lightPoles.poleCode,
  zone: lightPoles.zone, ward: lightPoles.ward, street: lightPoles.street,
  category: complaints.category, priority: complaints.priority, citizenName: complaints.citizenName,
  createdAt: complaints.createdAt, status: complaints.status, version: complaints.version,
  assignedTeam: complaints.assignedTeam, resolvedAt: complaints.resolvedAt, resolvedBy: complaints.resolvedBy,
};
export async function complaintDetail(reference: string) {
  const [row] = await db.select({
    ...complaintRowSelection, remarks: complaints.remarks, mobile: complaints.mobile, email: complaints.email,
    pole: { poleCode: lightPoles.poleCode, zone: lightPoles.zone, ward: lightPoles.ward,
      street: lightPoles.street, address: lightPoles.address, latitude: lightPoles.latitude,
      longitude: lightPoles.longitude, operationalStatus: lightPoles.operationalStatus, deletedAt: lightPoles.deletedAt },
    id: complaints.id,
  }).from(complaints).innerJoin(lightPoles, eq(complaints.poleId, lightPoles.id)).where(eq(complaints.complaintCode, reference));
  if (!row) throw new ComplaintError(404, "Complaint not found.");
  const attachments = await db.select({ id: complaintAttachments.id, contentType: complaintAttachments.contentType,
    width: complaintAttachments.width, height: complaintAttachments.height }).from(complaintAttachments)
    .where(eq(complaintAttachments.complaintId, row.id));
  return GetAdminComplaintResponse.parse({ ...row, pole: { ...row.pole, archived: !!row.pole.deletedAt }, attachments });
}

export async function updateComplaint(reference: string, raw: unknown, actor: { id: number; name: string }) {
  // strict() matters: never silently accept spoofed actor/timestamp fields.
  const parsed = UpdateAdminComplaintBody.strict().safeParse(raw);
  if (!parsed.success) throw new ComplaintError(400, "Choose valid changes and provide the current version. Remarks must be at most 2000 characters.");
  const input = parsed.data;
  if (input.assignedTeam != null && !maintenanceTeams.some(t => t === input.assignedTeam))
    throw new ComplaintError(400, "Choose a configured maintenance team or unassign.");
  await db.transaction(async tx => {
    const [current] = await tx.select().from(complaints).where(eq(complaints.complaintCode, reference)).for("update");
    if (!current) throw new ComplaintError(404, "Complaint not found.");
    if (current.version !== input.version) throw new ComplaintError(409, "This complaint changed in another session. Reload its latest details before trying again.");
    const remarks = input.remarks?.trim() || null;
    if (input.status !== undefined && !transitions[current.status]?.includes(input.status))
      throw new ComplaintError(400, "Choose a supported, different complaint status.");
    if (input.status && (input.status === "Resolved" || input.status === "Open") && !remarks)
      throw new ComplaintError(400, input.status === "Resolved" ? "Resolution remarks are required." : "A reopening reason is required.");
    const changes: { type: string; oldValue: string | null; newValue: string | null }[] = [];
    if (input.status !== undefined) changes.push({ type: "status", oldValue: current.status, newValue: input.status });
    if (input.priority !== undefined && input.priority !== current.priority)
      changes.push({ type: "priority", oldValue: current.priority, newValue: input.priority });
    if (input.assignedTeam !== undefined && input.assignedTeam !== current.assignedTeam)
      changes.push({ type: "assignment", oldValue: current.assignedTeam, newValue: input.assignedTeam });
    if (!changes.length) throw new ComplaintError(400, "No changes to save.");
    const now = new Date();
    await tx.update(complaints).set({
      ...(input.status !== undefined ? {
        status: input.status,
        resolvedAt: input.status === "Resolved" ? now : null,
        resolvedBy: input.status === "Resolved" ? actor.id : null,
      } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.assignedTeam !== undefined ? { assignedTeam: input.assignedTeam } : {}),
      version: current.version + 1, updatedAt: now,
    }).where(eq(complaints.id, current.id));
    await tx.insert(complaintHistory).values(changes.map(change => ({
      ...change, complaintId: current.id, remarks, actorType: "administrator",
      actorId: actor.id, actorName: actor.name, createdAt: now,
    })));
  });
  return complaintDetail(reference);
}
