export function httpError(message, status = 400, code = '') {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}
