export async function hashPw(password) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cr:' + password));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
