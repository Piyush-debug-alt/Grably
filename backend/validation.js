function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  throw error;
}

function text(value, label, limit) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || trimmed.length > limit) fail(400, label + ' must be 1–' + limit + ' characters.');
  return trimmed;
}

function number(value, label, min, max) {
  const result = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(result) || result < min || result > max) fail(400, 'Enter a valid ' + label + '.');
  return result;
}

function date(value, label) {
  const stamp = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(stamp)) fail(400, 'Enter a valid ' + label + '.');
  return new Date(stamp);
}

function mongoId(id) {
  if (typeof id !== 'string' || !/^[\da-f]{24}$/i.test(id)) fail(400, 'Invalid record ID.');
  return id.toLowerCase();
}

function sqlId(id) {
  const value = number(id, 'record ID', 1, 4294967295);
  if (!Number.isInteger(value)) fail(400, 'Invalid record ID.');
  return value;
}

module.exports = { fail, text, number, date, mongoId, sqlId };
