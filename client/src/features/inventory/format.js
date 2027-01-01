const units = new Intl.NumberFormat('en-IN');
const change = new Intl.NumberFormat('en-IN', { signDisplay: 'exceptZero' });
// The warehouses are in India, so a day is an Indian day wherever the browser is.
const time = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export const formatUnits = (value) => units.format(value);
export const formatChange = (value) => change.format(value);
export const formatTime = (value) => time.format(new Date(value));
