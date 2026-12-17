export const staffRoles = ["admin", "moderator", "organizer", "support"] as const;
export type StaffRole = typeof staffRoles[number];
export const staffRoleLabels: Record<StaffRole, string> = { admin: "Администратор", moderator: "Модератор", organizer: "Организатор", support: "Поддержка" };
