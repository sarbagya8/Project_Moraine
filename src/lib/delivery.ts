const messages: Record<string, string> = {
  queued: "Notification queued.",
  pending: "Notification pending.",
  accepted: "WhatsApp accepted the request. Delivery is unconfirmed.",
  sent: "The provider reports sending. Delivery is unconfirmed.",
  delivered: "WhatsApp reports delivery.",
  read: "WhatsApp reports a read receipt.",
  failed: "Message failed.",
  simulated: "Simulation only. No message sent.",
  not_configured: "WhatsApp is off. Check for a responder update.",
  disabled: "Notifications are disabled.",
};
export function deliveryMessage(status: string) {
  return messages[status] || "Message delivery is unverified.";
}

export type PushReport = { attempted: number; accepted: number | null };

export function pushSummary(report?: PushReport | null) {
  if (!report) return "No report";
  if (!report.attempted) return "No enrolled devices";
  if (report.accepted == null) return "Unconfirmed";
  return report.accepted + " of " + report.attempted + " accepted";
}
