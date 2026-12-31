export const STAFF_ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'];

// May change products and categories. Warehouse staff may only look at products.
export const CATALOGUE_MANAGERS = ['ADMIN', 'INVENTORY_MANAGER'];

export const ROLE_LABELS = {
  ADMIN: 'Admin',
  INVENTORY_MANAGER: 'Inventory Manager',
  WAREHOUSE_STAFF: 'Warehouse Staff',
  CUSTOMER: 'Customer',
};

export const isStaff = (user) => STAFF_ROLES.includes(user?.role);
export const canManageCatalogue = (user) => CATALOGUE_MANAGERS.includes(user?.role);
