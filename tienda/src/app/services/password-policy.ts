export function validPassword(password: string): boolean {
    if (!password) return false;
    const length = Array.from(password).length;
    return length >= 8 && length <= 128 && /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password)
      && /\p{N}/u.test(password) && /[\p{P}\p{S}]/u.test(password);
}
