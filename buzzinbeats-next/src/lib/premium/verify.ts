import "server-only";
import { resolve4, resolveTxt } from "node:dns/promises";
import { connect } from "node:tls";
import { isIPv4 } from "node:net";
import { target, type Domain } from "./service";

// Only dial the operator-configured ingress. Never open sockets to user-supplied addresses.
export async function verify(d: Domain) {
  if (!target || !isIPv4(target)) throw Error("Ingress unavailable");
  try {
    if (
      d.code === "custom" &&
      !(await resolveTxt("_buzzinbeats." + d.host)).some(
        (r) => r.join("") === d.challenge,
      )
    )
      return "Verification failed";
    const ips = await resolve4(d.host);
    if (!ips.length || ips.some((ip) => ip !== target))
      return "DNS configuration required";
  } catch {
    return "Verification failed";
  }
  const ip = target;
  return new Promise<string>((resolve) => {
    const socket = connect(
      { host: ip, port: 443, servername: d.host, rejectUnauthorized: true },
      () => finish("Connected"),
    );
    function finish(state: string) {
      socket.destroy();
      resolve(state);
    }
    socket.setTimeout(5000, () => finish("SSL provisioning"));
    socket.on("error", () => finish("SSL provisioning"));
  });
}
