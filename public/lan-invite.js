const publicPage = 'https://victorisacc.github.io/orbe-stop/';

function isLocalAddress(address) {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some(octet => !Number.isInteger(octet) || octet < 0 || octet > 255)) return false;
  const [first, second] = octets;
  return first === 10 || first === 172 && second >= 16 && second <= 31
    || first === 192 && second === 168 || first === 169 && second === 254;
}

export function localInvitationTarget(fragment) {
  const match = /^#wifi=([0-9.]{7,15}):([1-9][0-9]{0,4})\/([A-Fa-f0-9]{10})$/.exec(fragment);
  if (!match) return null;
  const [, ip, port, code] = match;
  const normalized = ip.split('.').map(Number).join('.');
  if (normalized !== ip || !isLocalAddress(ip) || Number(port) > 65535) return null;
  const destination = new URL('http://' + ip + ':' + port + '/orbe-stop/');
  destination.searchParams.set('sala', code.toUpperCase());
  return destination.href;
}

export function localShareLink(address) {
  if (address.protocol !== 'http:' || address.pathname !== '/orbe-stop/' || address.username || address.password || address.hash) return null;
  const fragment = '#wifi=' + address.hostname + ':' + (address.port || '80') + '/' + address.searchParams.get('sala');
  if (!localInvitationTarget(fragment)) return null;
  return publicPage + fragment;
}
