# Remote management

[README](../README.md) · [User guide](USER-GUIDE.md) · [Relay deployment](RELAY-DEPLOYMENT.md)

DOAL hosts your Minecraft processes and validates the remote user's account and grants. For friends to start assigned servers independently, leave the host machine awake, signed into Windows if startup is enabled there, and running DOAL with automatic hosting enabled.

## Prepare the host

1. In DOAL on the host, sign in as the installation owner. Check that each assigned server starts and stops from the local Console.
2. In **Accounts > People**, create or invite each friend as a separate account. For an invitation, give the username and invitation code privately and have the user activate the account. Pairing needs an active host account and its password.
3. For each server, open **Permissions**. Create a role or use direct grants. In **Account assignments**, select the friend, enable access to this server and grant viewing and the appropriate lifecycle controls. Save the assignment and repeat only for the servers they should see. Keep raw console, file and other sensitive grants limited to accounts that need them. A role override applies only to the selected account and server.
4. Open **Remote management > Host settings**. Use a private network or VPN interface for direct connections. Use `127.0.0.1` for a same-machine check or a relay-only setup. Select a free management port and choose **Start host**. For internet connectivity, save the relay settings before enrolling clients. [Relay deployment](RELAY-DEPLOYMENT.md)
5. Enable **Start host automatically when DOAL opens** and **Save connectivity settings**. In the local desktop settings, enable **Close to system tray** to keep the app open when closing its window. In a packaged Windows install, enable **Launch at Windows sign-in** if you want DOAL to start for that Windows user.

## Enroll a client

1. On the host, enter the friend's username under **Enroll a device** and generate a pairing bundle. It is single-use and expires after five minutes. Creating another bundle for that account invalidates the earlier one.
2. Send the bundle privately to the intended client. Compare the displayed TLS certificate fingerprint through a separate trusted channel.
3. On the client, open **Remote management > Connect to host**. Paste the bundle, enter the credentials for the account on the host, name the device and choose **Pair and sign in**.
4. Verify that only the assigned servers appear. Select a server and start it from the status controls. Wait for a running state before connecting from Minecraft. The Minecraft port and address are separate from DOAL's management connection.
5. Reopen DOAL and the Remote management panel to test reconnect. Enrolled clients can automatically reconnect for up to 180 days, subject to revocation, host availability and certificate lifetime. The saved host certificate lasts up to 365 days.

## Use and revoke access

- Use the remote workspace to check permitted server status, console, players, worlds, backups, files, Companion telemetry, software details and monitoring. Available actions depend on grants and host policy. Software installation and Java selection remain host-side settings.
- Streams and file transfers need a stable connection. After an interrupted write, refresh and inspect the host before repeating it. Use **Reconnect / refresh** if the connection has not yet recovered.
- Use **Forget device / sign out** on the client to remove its remembered connection. Use **Enrolled devices > Revoke** on the host to revoke a specific device. Use account and server permissions to disable an account or remove its assignment. **Stop host** revokes all enrolled devices. Ordinary DOAL restarts preserve enrollment.

## Validate the setup

Test with a member account and a second trusted device. Check that assigned servers support the intended actions, unassigned servers are hidden, disabling a grant prevents the corresponding action, revocation blocks reconnect, and a normal host restart reconnects the still-authorized device. Direct local pairing, encrypted transfers, permission changes and relay reconnection were exercised in Windows test profiles. Public relay use and independent-device testing require your environment. [Verification ledger](project/DEVELOPMENT-LEDGER.md)
