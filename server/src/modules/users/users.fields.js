// The only user fields that may leave the server. passwordHash must never be added.
export const publicUserFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  warehouseId: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
};

export function toPublicUser(user) {
  return Object.fromEntries(Object.keys(publicUserFields).map((field) => [field, user[field]]));
}
