// Tests for lan.mjs: which IPv4 address the --lan URL advertises.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickLanIPv4 } from "../lan.mjs";

const v4 = (address, internal = false) => ({ family: "IPv4", address, internal });

test("Wi-Fi 192.168.x wins over a VPN adapter in 172.16/12 listed first", () => {
  const ifaces = {
    "Local Area Connection* 3": [v4("169.254.66.187")],
    Ethernet: [v4("169.254.213.80")],
    "Wi-Fi": [v4("192.168.7.14")],
    vgate0: [v4("172.30.224.15")],
    Loopback: [v4("127.0.0.1", true)],
  };
  assert.equal(pickLanIPv4(ifaces), "192.168.7.14");
});

test("a virtual adapter loses to a physical one even with a better-looking range", () => {
  const ifaces = {
    "vEthernet (WSL)": [v4("192.168.80.1")],
    "Wi-Fi": [v4("10.0.0.23")],
  };
  assert.equal(pickLanIPv4(ifaces), "10.0.0.23");
});

test("Tailscale 100.x is not chosen over a private address", () => {
  assert.equal(pickLanIPv4({ tailscale0: [v4("100.101.102.103")], en0: [v4("192.168.1.5")] }), "192.168.1.5");
});

test("link-local and internal addresses are never chosen", () => {
  assert.equal(pickLanIPv4({ Ethernet: [v4("169.254.1.1")], lo: [v4("127.0.0.1", true)] }), null);
});

test("falls back to a virtual adapter when it is the only candidate", () => {
  assert.equal(pickLanIPv4({ vgate0: [v4("172.30.224.15")] }), "172.30.224.15");
});

test("IPv6 entries and Node's numeric family form are handled", () => {
  const ifaces = { "Wi-Fi": [{ family: "IPv6", address: "fe80::1", internal: false }, { family: 4, address: "192.168.0.9", internal: false }] };
  assert.equal(pickLanIPv4(ifaces), "192.168.0.9");
});
