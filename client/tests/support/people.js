import { makeUser, ok, renderApp } from './renderApp.jsx';

export const delhi = {
  id: 1, code: 'DEL', name: 'Delhi Warehouse', addressLine: 'Plot 12', city: 'New Delhi', state: 'Delhi', pincode: '110020', isActive: true,
};
export const pune = { ...delhi, id: 2, code: 'PNQ', name: 'Pune Warehouse', city: 'Pune', state: 'Maharashtra', pincode: '411001' };
export const closed = { ...delhi, id: 3, code: 'OLD', name: 'Old Warehouse', isActive: false };

export const me = makeUser({ id: 1, role: 'ADMIN' });
export const ravi = makeUser({ id: 2, name: 'Ravi', email: 'ravi@example.com', role: 'WAREHOUSE_STAFF', warehouseId: 1 });
export const meena = makeUser({ id: 3, name: 'Meena', email: 'meena@example.com', role: 'INVENTORY_MANAGER', phone: '9876543210' });
export const kiran = makeUser({ id: 4, name: 'Kiran', email: 'kiran@example.com' }); // customer
export const everybody = [me, ravi, meena, kiran];
export const userList = (users, values) => ok({ users, page: 1, pageSize: 20, total: users.length, ...values });

// Opens a page as staff with the usual answers, unless the test gives others.
export const openAs = (role, path, answers) => renderApp({
  path, user: makeUser({ role }),
  answers: { 'get /warehouses': ok({ warehouses: [delhi, pune, closed] }), 'get /users': userList(everybody), ...answers },
});
