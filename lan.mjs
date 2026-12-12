// Picks the IPv4 address the --lan URL advertises. A phone on the same Wi-Fi
// must be able to reach it, so physical adapters beat VPN and virtual ones
// (a corporate VPN such as vgate0 can hold 172.30.x, WSL/Hyper-V 172.x or 192.168.x),
// and home-router ranges beat other private ranges. Link-local 169.254.x never wins.
const VIRTUAL = /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|docker|tailscale|zerotier|wireguard|vpn|vgate|bluetooth|^(wg|tun|tap|utun|br-|virbr)/i;

function rangeRank(ip) {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  const m = ip.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return 2;
  return 3;
}

export function pickLanIPv4(interfaces) {
  const candidates = [];
  for (const [name, addrs] of Object.entries(interfaces || {})) {
    for (const a of addrs || []) {
      const v4 = a && (a.family === "IPv4" || a.family === 4);
      if (!v4 || a.internal || a.address.startsWith("169.254.")) continue;
      candidates.push({ ip: a.address, rank: (VIRTUAL.test(name) ? 10 : 0) + rangeRank(a.address), order: candidates.length });
    }
  }
  candidates.sort((x, y) => x.rank - y.rank || x.order - y.order);
  return candidates[0]?.ip ?? null;
}
