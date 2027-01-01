// The API accepts only these reasons. A test compares them with the server's list.
export const REASONS = {
  count: ['Opening stock', 'Stock count', 'Lost or stolen', 'Found'],
  damage: ['Broken', 'Expired', 'Water damage'],
  writeOff: ['Thrown away', 'Given for recycling'],
};

export const MOVEMENT_LABELS = {
  ADJUSTMENT: 'Count',
  DAMAGE: 'Damage',
  WRITE_OFF: 'Write-off',
  GRN_RECEIPT: 'Goods received',
  RESERVE: 'Reserved for order',
  RELEASE: 'Reservation released',
  DISPATCH: 'Dispatched',
  TRANSFER_OUT: 'Transfer out',
  TRANSFER_IN: 'Transfer in',
  RETURN_IN: 'Customer return',
};
