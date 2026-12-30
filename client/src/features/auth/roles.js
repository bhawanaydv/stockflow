export const STAFF_ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'];

export const ROLE_LABELS = {
  ADMIN: 'Admin',
  INVENTORY_MANAGER: 'Inventory Manager',
  WAREHOUSE_STAFF: 'Warehouse Staff',
  CUSTOMER: 'Customer',
};

export const isStaff = (user) => STAFF_ROLES.includes(user?.role);
