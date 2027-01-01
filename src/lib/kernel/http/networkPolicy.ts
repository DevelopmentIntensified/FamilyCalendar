/**
 * Which network addresses a server-side request may reach. A person types the
 * address (a feed, a Nextcloud server), so on the public site the server must
 * never be steered at the host's own or internal network; a self-hosted copy
 * is expected to reach the home network and turns that on
 * (`ALLOW_PRIVATE_NETWORKS=1`).
 *
 * Always refused, either way: loopback, unspecified, link-local (cloud
 * metadata lives at 169.254.169.254) and IPv4-mapped IPv6. Refused unless
 * private networks are allowed: RFC 1918, carrier-grade NAT (100.64/10), IPv6
 * unique-local, and names that are only meaningful inside a network (`.local`,
 * `.internal`, `.lan`, `.home.arpa`, a single label).
 *
 * Doc: src/lib/kernel/README.md#outbound-http
 */

export type NetworkPolicy = { readonly allowPrivate: boolean };

function ipv4Parts(host: string): [number, number] | null {
	const match = host.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
	return match ? [Number(match[1]), Number(match[2])] : null;
}

/** True when a request to this literal IP (either family) must be refused. */
export function isBlockedAddress(address: string, policy: NetworkPolicy): boolean {
	const host = address.toLowerCase().replace(/^\[|\]$/g, '');
	if (host === '::1' || host === '::' || host.startsWith('fe80:')) return true;
	if (host.startsWith('::ffff:')) return true;
	const v4 = ipv4Parts(host);
	if (v4) {
		const [a, b] = v4;
		if (a === 127 || a === 0 || (a === 169 && b === 254)) return true;
		if (policy.allowPrivate) return false;
		return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
	}
	if (host.includes(':')) return !policy.allowPrivate && /^f[cd]/.test(host);
	return false;
}

/** True when a request to this host name (or literal IP) must be refused, judged on the text alone. */
export function isBlockedHost(hostname: string, policy: NetworkPolicy): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
	if (host === 'localhost' || host.endsWith('.localhost')) return true;
	if (host === 'metadata.google.internal') return true;
	if (host.includes(':') || ipv4Parts(host)) return isBlockedAddress(host, policy);
	if (policy.allowPrivate) return false;
	const internalSuffix = ['.local', '.internal', '.lan', '.home.arpa', '.intranet', '.corp'];
	return !host.includes('.') || internalSuffix.some((suffix) => host.endsWith(suffix));
}
