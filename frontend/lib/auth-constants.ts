export const ADMIN_EMAIL = "n.delice5+staff2@gmail.com";

type ConfirmableUser = {
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
};

export function isAdminEmail(email: string | null | undefined) {
  return email?.toLowerCase() === ADMIN_EMAIL;
}

export function hasConfirmedEmail(user: ConfirmableUser) {
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}
