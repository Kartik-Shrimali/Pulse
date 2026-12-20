const dns = require('dns');
const net = require('net');
const { env } = require('../config/env');
const { ApiError } = require('./ApiError');

// Protects against SSRF: users type the URLs the checker calls, so without this
// they could make the server call itself, the local network or the cloud
// metadata service (169.254.169.254). See ARCHITECTURE.md 4.4.

const ALLOWED_PROTOCOLS = ['http:', 'https:'];

// IANA special-purpose ranges: anything that is not an ordinary public address.
const BLOCKED_IPV4 = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT, shared by provider internals
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, includes cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // old 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, includes broadcast 255.255.255.255
];

const BLOCKED_IPV6 = [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  // No rule for IPv4 written as IPv6 (::ffff:127.0.0.1): net.BlockList already
  // checks those against the IPv4 rules above. Adding ::ffff:0:0/96 here would
  // block every IPv4 address, because BlockList maps in both directions.
  ['64:ff9b::', 96], // NAT64, embeds an IPv4 address
  ['64:ff9b:1::', 48], // local NAT64
  ['100::', 64], // discard
  ['2001::', 23], // IETF protocol assignments, includes Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, embeds an IPv4 address
  ['fc00::', 7], // unique local (the IPv6 private range)
  ['fe80::', 10], // link-local
  ['fec0::', 10], // old site-local
  ['ff00::', 8], // multicast
];

const blockList = new net.BlockList();
for (const [address, prefix] of BLOCKED_IPV4) blockList.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of BLOCKED_IPV6) blockList.addSubnet(address, prefix, 'ipv6');

const UNSAFE_ADDRESS_MESSAGE = 'URL points to localhost, a private network or a reserved address';

// Pure check on one IP address. Anything that is not a valid IP counts as
// blocked, so a surprise value can never be let through by mistake.
function isBlockedAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return blockList.check(address, 'ipv4');
  if (family === 6) return blockList.check(address, 'ipv6');
  return true;
}

function unsafe(message) {
  return new ApiError(400, 'UNSAFE_URL', message);
}

function parseHttpUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw unsafe('URL is not valid');
  }
  if (!ALLOWED_PROTOCOLS.includes(parsed.protocol)) {
    throw unsafe('Only http and https URLs are allowed');
  }
  // fetch refuses URLs with credentials anyway, and a password stored in a
  // monitor URL would be shown on the dashboard and kept in the database.
  if (parsed.username !== '' || parsed.password !== '') {
    throw unsafe('URLs with a username or password are not allowed');
  }
  return parsed;
}

// Throws ApiError 400 UNSAFE_URL if the URL must not be called, resolves if it
// is safe. The URL parser has already turned tricks like http://2130706433 or
// http://0x7f.1 into 127.0.0.1, so only the normal forms need checking.
//
// DNS errors (for example a domain that does not exist) are passed on as they
// are, not turned into UNSAFE_URL: the checker records those as DNS_FAILURE.
//
// Options exist for tests and local work only: `lookup` replaces dns.lookup so
// tests never use the internet, and `allowPrivate` (default ALLOW_PRIVATE_URLS,
// which env.js refuses in production) skips the address check. The protocol
// and credentials checks always run.
async function assertSafeUrl(
  url,
  { lookup = dns.promises.lookup, allowPrivate = env.ALLOW_PRIVATE_URLS } = {}
) {
  const parsed = parseHttpUrl(url);
  if (allowPrivate) return;

  // IPv6 hosts come back from the URL parser in brackets, like [::1].
  const hostname = parsed.hostname.replace(/^\[(.*)\]$/, '$1');

  // `all: true` because a hostname can have several addresses and fetch may
  // use any of them, so one private address among public ones is still unsafe.
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isBlockedAddress(address))) {
    throw unsafe(UNSAFE_ADDRESS_MESSAGE);
  }
}

module.exports = { assertSafeUrl, isBlockedAddress };
