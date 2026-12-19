// Password hashing shared by support and portal account flows.
// Kept separate from support-store so page compilation does not pull MongoDB into a password form.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export async function hashPassword(password) {
    const salt = randomBytes(16).toString('hex');
    return { salt, hash: (await scrypt(String(password), salt, 64)).toString('hex') };
}

export async function verifyPassword(password, salt, hashHex) {
    const expected = Buffer.from(String(hashHex), 'hex');
    if (expected.length !== 64) return false;
    return timingSafeEqual(await scrypt(String(password), String(salt), 64), expected);
}
