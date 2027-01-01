export const STAFF_ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'];

// May change products and categories. Warehouse staff may only look at products.
export const CATALOGUE_MANAGERS = ['ADMIN', 'INVENTORY_MANAGER'];

// May look at all warehouses. Only an admin may change them.
export const WAREHOUSE_VIEWERS = ['ADMIN', 'INVENTORY_MANAGER'];
// May count and write off stock. Warehouse staff see their own warehouse and report damage.
export const STOCK_MANAGERS = ['ADMIN', 'INVENTORY_MANAGER'];
export const ADMIN_ONLY = ['ADMIN'];

export const ROLE_LABELS = {
  ADMIN: 'Admin',
  INVENTORY_MANAGER: 'Inventory Manager',
  WAREHOUSE_STAFF: 'Warehouse Staff',
  CUSTOMER: 'Customer',
};

export const isAdmin = (user) => user?.role === 'ADMIN';
export const isStaff = (user) => STAFF_ROLES.includes(user?.role);
export const canManageStock = (user) => STOCK_MANAGERS.includes(user?.role);
export const canManageCatalogue = (user) => CATALOGUE_MANAGERS.includes(user?.role);
