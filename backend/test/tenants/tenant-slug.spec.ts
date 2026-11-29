import { isValidSlug } from 'src/tenants/domain/tenant-slug';

describe('isValidSlug', () => {
  it.each(['abc', 'local1', 'a-b', 'a'.repeat(30)])('accepts %s', (s) => {
    expect(isValidSlug(s)).toBe(true);
  });

  it.each([
    'ab',
    'a'.repeat(31),
    'Local1',
    'local_1',
    '-abc',
    'abc-',
    'www',
    'api',
    'app',
    'admin',
    'screen',
    'assets',
    'inspector',
    'manifest',
    'public',
    'expo-dev-plugins',
  ])('rejects %s', (s) => {
    expect(isValidSlug(s)).toBe(false);
  });
});
