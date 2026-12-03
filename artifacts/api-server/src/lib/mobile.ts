// Registration and tracking must use identical formatting rules. A local number
// and a country-prefixed number are deliberately NOT treated as interchangeable.
export const normalizeMobile = (value: string) => value.trim().replace(/[\s().-]/g, "");
export const validMobile = (value: string) => /^(\d{10}|\+[1-9]\d{6,14})$/.test(value);
