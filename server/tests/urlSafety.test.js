const { assertSafeUrl, isBlockedAddress } = require('../src/utils/urlSafety');

// Unit tests for utils/urlSafety.js (task 3.2). Tests must never use the
// internet: IP literals and `localhost` go through the real dns.lookup, which
// answers them on this machine, and public hostnames use a fake lookup.

const PUBLIC_IP = '93.184.215.14';

function fakeLookup(...addresses) {
  return async () => addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
}

async function expectUnsafe(promise, message) {
  await expect(promise).rejects.toMatchObject({
    name: 'ApiError',
    statusCode: 400,
    code: 'UNSAFE_URL',
    ...(message && { message }),
  });
}

const ADDRESS_MESSAGE = 'URL points to localhost, a private network or a reserved address';

describe('assertSafeUrl: the cases from TASKS.md 3.2', () => {
  test.each([
    'http://localhost',
    'http://127.0.0.1',
    'http://192.168.1.1',
    'http://169.254.169.254/latest/meta-data/',
  ])('blocks %s', async (url) => {
    await expectUnsafe(assertSafeUrl(url), ADDRESS_MESSAGE);
  });

  test('blocks ftp://example.com before any DNS lookup', async () => {
    const lookup = jest.fn();
    await expectUnsafe(
      assertSafeUrl('ftp://example.com', { lookup }),
      'Only http and https URLs are allowed'
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  test('allows a normal public URL', async () => {
    const lookup = jest.fn(fakeLookup(PUBLIC_IP));
    await expect(assertSafeUrl('https://example.com/health', { lookup })).resolves.toBeUndefined();
    expect(lookup).toHaveBeenCalledWith('example.com', expect.objectContaining({ all: true }));
  });

  test('allows a public IP address typed directly', async () => {
    await expect(assertSafeUrl(`http://${PUBLIC_IP}:8080/`)).resolves.toBeUndefined();
  });
});

describe('assertSafeUrl: other blocked URLs', () => {
  test.each([
    'http://10.0.0.5',
    'http://172.16.0.1',
    'http://172.31.255.255',
    'http://0.0.0.0',
    'http://100.64.0.1',
    'http://[::1]',
    'http://[fd00::1]',
    'http://[fe80::1]',
    // IPv4 written as IPv6
    'http://[::ffff:127.0.0.1]',
    'http://[::ffff:169.254.169.254]',
    // Other ways of writing 127.0.0.1 that the URL parser normalises
    'http://2130706433',
    'http://0x7f.0.0.1',
    'http://127.1',
  ])('blocks %s', async (url) => {
    await expectUnsafe(assertSafeUrl(url), ADDRESS_MESSAGE);
  });

  test.each(['file:///etc/passwd', 'javascript:alert(1)', 'gopher://example.com'])(
    'blocks the %s protocol',
    async (url) => {
      await expectUnsafe(assertSafeUrl(url), 'Only http and https URLs are allowed');
    }
  );

  test('blocks a string that is not a URL', async () => {
    await expectUnsafe(assertSafeUrl('not a url'), 'URL is not valid');
  });

  test('blocks a hostname that resolves to a private address', async () => {
    await expectUnsafe(
      assertSafeUrl('https://internal.example.com', { lookup: fakeLookup('10.1.2.3') }),
      ADDRESS_MESSAGE
    );
  });

  test('blocks a hostname with a private address among public ones', async () => {
    await expectUnsafe(
      assertSafeUrl('https://mixed.example.com', {
        lookup: fakeLookup(PUBLIC_IP, '2606:4700::1111', '127.0.0.1'),
      }),
      ADDRESS_MESSAGE
    );
  });

  test('blocks a hostname that resolves to no addresses', async () => {
    await expectUnsafe(assertSafeUrl('https://empty.example.com', { lookup: fakeLookup() }));
  });
});

describe('assertSafeUrl: usernames and passwords in URLs', () => {
  const CREDENTIALS_MESSAGE = 'URLs with a username or password are not allowed';

  test.each([
    'https://user@example.com',
    'https://user:secret@example.com/health',
    'https://:secret@example.com',
  ])('blocks %s before any DNS lookup', async (url) => {
    const lookup = jest.fn();
    await expectUnsafe(assertSafeUrl(url, { lookup }), CREDENTIALS_MESSAGE);
    expect(lookup).not.toHaveBeenCalled();
  });

  test('still blocks them when allowPrivate is true', async () => {
    await expectUnsafe(
      assertSafeUrl('http://user:secret@localhost:3000', { allowPrivate: true }),
      CREDENTIALS_MESSAGE
    );
  });

  test('allows an @ in the path or query', async () => {
    const lookup = fakeLookup(PUBLIC_IP);
    await expect(
      assertSafeUrl('https://example.com/users/@kartik?email=a@b.com', { lookup })
    ).resolves.toBeUndefined();
  });
});

describe('assertSafeUrl: DNS errors and the private URL switch', () => {
  test('passes a DNS error on unchanged so the checker can record DNS_FAILURE', async () => {
    const dnsError = Object.assign(new Error('getaddrinfo ENOTFOUND nope.invalid'), {
      code: 'ENOTFOUND',
    });
    const lookup = async () => {
      throw dnsError;
    };
    await expect(assertSafeUrl('https://nope.invalid', { lookup })).rejects.toBe(dnsError);
  });

  test('allowPrivate skips the address check', async () => {
    await expect(
      assertSafeUrl('http://localhost:3000', { allowPrivate: true })
    ).resolves.toBeUndefined();
  });

  test('allowPrivate still blocks other protocols', async () => {
    await expectUnsafe(
      assertSafeUrl('ftp://localhost', { allowPrivate: true }),
      'Only http and https URLs are allowed'
    );
  });

  test('defaults to ALLOW_PRIVATE_URLS, which is false in tests', async () => {
    expect(process.env.ALLOW_PRIVATE_URLS).toBe('false');
    await expectUnsafe(assertSafeUrl('http://127.0.0.1'));
  });
});

describe('isBlockedAddress', () => {
  test.each([
    '127.0.0.1',
    '10.255.255.255',
    '172.16.0.0',
    '192.168.0.1',
    '169.254.169.254',
    '100.127.255.255',
    '192.0.2.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:7f00:1',
    '::ffff:192.168.1.1',
    '64:ff9b::a00:1',
    '2001:db8::1',
    '2002:a00:1::',
    'fc00::1',
    'fe80::1',
    'ff02::1',
  ])('blocks %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  test.each([
    '8.8.8.8',
    '1.1.1.1',
    PUBLIC_IP,
    // Just outside the private ranges
    '172.15.255.255',
    '172.32.0.0',
    '100.63.255.255',
    '2606:4700::1111',
    '2001:4860:4860::8888',
    // A public IPv4 address written as IPv6 is still public
    '::ffff:8.8.8.8',
  ])('allows %s', (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });

  test.each(['', 'localhost', '999.1.1.1', undefined])('treats %p (not an IP) as blocked', (value) => {
    expect(isBlockedAddress(value)).toBe(true);
  });
});
