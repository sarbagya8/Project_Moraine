export function historical(value: string | null | undefined, seconds: number, now = Date.now()) {
  if (!value) return true;
  const age = now - Date.parse(value);
  return !Number.isFinite(age) || age < -30000 || age > seconds * 1000;
}
