# Private relay deployment

[README](../README.md) · [Remote management](REMOTE-MANAGEMENT.md)

Use a DOAL relay when the host and clients cannot reach each other directly over your LAN or VPN. Both connect outbound to the relay. Run it on a trusted machine with public DNS, a valid certificate for that hostname and an inbound raw TLS/TCP port. The relay is a management transport. Minecraft gameplay still needs its own connectivity.

## Configure the host and relay

1. In DOAL, open **Remote management > Host settings**. Configure automatic hosting, choose a private interface or `127.0.0.1` for relay-only access, enable relay connectivity and save the relay DNS name and port. Copy the generated relay route ID.
2. On the relay machine install a supported Node.js release, version 22 or newer. Copy the `relay-service` directory and prepare a TLS private key and full certificate chain. Give the service account read access to these files. Keep the private key outside the source tree.
3. Configure the relay hostname, port, certificate file, private key file and allowlisted routes. Add one route per trusted installation. The values and included service unit are documented with the relay source. [Environment variables and service unit](../relay-service/README.md)
4. From the relay directory run `node server.mjs --check`. This validates the local certificate, configuration and route format. Run `node server.mjs` through a service manager under a dedicated account. Use the supplied unit on a compatible Linux host and adjust paths to match your installation.
5. Allow inbound TCP to the chosen relay port and outbound TCP from the DOAL endpoint machines. Keep the host listener private. When DOAL shows **Relay online and ready for clients**, generate fresh pairing bundles and test from a separate client network.

## Maintain the relay

- Renew the TLS certificate before expiry and restart the service on certificate or allowed-route changes. Monitor availability and keep Node and the host OS up to date.
- Allowlisted routes need their registration secret. The host stores its secret locally. Verify each enrolled DOAL host fingerprint through a separate trusted channel. The relay forwards an end-to-end encrypted DOAL connection and can observe traffic metadata.
- Measure load before sharing a deployment widely. Rate limits, idle timeouts and an explicit route allowlist are present. Public deployment, network reachability and throughput require verification on the chosen infrastructure. [Relay source and operations](../relay-service/README.md)
