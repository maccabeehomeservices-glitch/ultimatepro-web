// Inventory calls that mirror Android ApiService.kt / CrmRepository.kt exactly
// (paths + bodies). Uses the shared axios instance from api.js (auth + 401 refresh).
// Server: backend/routes/inventory.js. Responses are bare arrays/objects.
import api from './api';

export const inventoryExtraApi = {
  // Settings (GET auto-creates the row)
  getSettings: () => api.get('/inventory/settings'),
  updateSettings: (enabled) => api.put('/inventory/settings', { enabled }),

  // Warehouse
  getWarehouse: () => api.get('/inventory/warehouse'),
  upsertWarehouseItem: (pricebookItemId, qtyOnHand, minQty) =>
    api.post('/inventory/warehouse', { pricebook_item_id: pricebookItemId, qty_on_hand: qtyOnHand, min_qty: minQty }),
  // Android only sends the fields it changes (qty from the stepper, min from the edit dialog).
  updateWarehouseItem: (itemId, { qtyOnHand, minQty } = {}) => {
    const body = {};
    if (qtyOnHand !== undefined) body.qty_on_hand = qtyOnHand;
    if (minQty !== undefined) body.min_qty = minQty;
    return api.put(`/inventory/warehouse/${itemId}`, body);
  },

  // Pricebook materials for "Add to Warehouse" (Android: getPricebookItems(type = "material"))
  getPricebookMaterials: () => api.get('/pricebook/items', { params: { type: 'material' } }),

  // Trucks
  getTrucks: () => api.get('/inventory/trucks'),
  createTruck: (name, assignedToId, assignedToType, assignedToName) =>
    api.post('/inventory/trucks', {
      name,
      assigned_to_id: assignedToId ?? null,
      assigned_to_type: assignedToType ?? null,
      assigned_to_name: assignedToName ?? null,
    }),
  // Rename and reassign. assigned_to_id is always sent, so null unassigns (backend replaces the assignment).
  updateTruck: (id, name, assignedToId, assignedToName) =>
    api.put(`/inventory/trucks/${id}`, {
      name,
      assigned_to_id: assignedToId ?? null,
      assigned_to_type: assignedToId ? 'tech' : null,
      assigned_to_name: assignedToName ?? null,
    }),
  deleteTruck: (id) => api.delete(`/inventory/trucks/${id}`),

  // Truck stock
  getTruckStock: (truckId) => api.get(`/inventory/trucks/${truckId}/stock`),
  // Server deletes the row and returns its qty to the warehouse.
  deleteTruckStockItem: (truckId, itemId) => api.delete(`/inventory/trucks/${truckId}/stock/${itemId}`),
  // items: [{ pricebook_item_id, qty, min_qty, is_permanent }]
  sendItemsToTruck: (truckId, items) => api.post(`/inventory/trucks/${truckId}/send-items`, { items }),
  // items: [{ pricebook_item_id, qty }]
  returnItemsFromTruck: (truckId, items) => api.post(`/inventory/trucks/${truckId}/return-items`, { items }),

  // Restock requests
  getRestockRequests: (status) =>
    api.get('/inventory/restock-requests', { params: status && status !== 'all' ? { status } : {} }),
  // items: [{ pricebook_item_id, item_name, qty_requested }]
  createRestockRequest: (truckId, notes, items) =>
    api.post('/inventory/restock-requests', { truck_id: truckId, notes: notes || null, items }),
  // items: [{ pricebook_item_id, qty_fulfilled }]
  fulfillRestockRequest: (id, items) => api.put(`/inventory/restock-requests/${id}/fulfill`, { items }),

  // Job deduction. Android defines this (InventoryViewModel.deductJobParts) but no screen calls it;
  // the server deducts automatically on job completion. Exported for parity only.
  // items: [{ pricebook_item_id, qty }]
  deductJobParts: (jobId, truckId, items) =>
    api.post(`/inventory/deduct-job/${jobId}`, { truck_id: truckId, items }),

  // Tech truck lookup (returns the truck row or null; NOT its stock)
  getTechTruck: (userId) => api.get(`/inventory/tech-truck/${userId}`),
};

// Server errors come back as { error } (inventory.js), sometimes { message }.
export function invErrorMessage(err, fallback) {
  return err?.response?.data?.error || err?.response?.data?.message || fallback;
}

export const asArray = (d) => (Array.isArray(d) ? d : []);
export const num = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
};
