# Performance and reproducibility

[README](../README.md) · [Development ledger](project/DEVELOPMENT-LEDGER.md)

The December 23 Windows checkpoint measured Electron 45.8.2 against the same local fixture setup. The table uses a single reported sample per scenario. App startup runs from main entry to finding the dashboard row, excluding process creation. Idle figures use seven one-second `app.getAppMetrics` samples. The working-set sum can include shared pages in several processes.

| Metric | Fresh before | Fresh after | Returning before | Returning after |
| --- | ---: | ---: | ---: | ---: |
| Startup to dashboard, ms | 334.90 | 339.11 | 297.65 | 335.29 |
| Idle working-set sum, MiB | 443.02 | 441.64 | 443.14 | 439.98 |
| Idle CPU sum, % | 0.228 | 0.070 | 0.121 | 0.021 |
| Dashboard to console DOM, ms | 32.56 | 19.70 | 23.38 | 20.74 |
| 1,200 IPC lines to last rendered line, ms | 56.54 | 45.07 | 57.23 | 39.65 |
| Filter to last line, ms | 6.20 | 6.40 | 8.40 | 6.50 |

The observed startup sample was slower after the changes. The profile captures DOM availability. Repeat measurements before generalizing CPU, RAM or latency differences to other hardware and workloads.

## Benchmarked operations

| Workload | Before | After |
| --- | ---: | ---: |
| Eight repeated Java discoveries | 2,220.84 ms | 268.60 ms |
| TLS handshakes for pairing and 50 requests | 51 | 2 |
| Authenticated loopback request median | 2.000 ms | 0.341 ms |
| Authenticated loopback request p95 | 2.559 ms | 0.533 ms |
| 16 MiB archive creation median | 188.48 ms | 172.64 ms |
| 16 MiB archive extraction median | 86.38 ms | 44.70 ms |
| Verified loopback upload median | 63.14 MiB/s | 70.79 MiB/s |
| Verified loopback download median | 62.26 MiB/s | 63.02 MiB/s |

The transfer check used three rounds per mode with 8 MiB plus 137 bytes and validated hashes. Archive cycles checked restored bytes. Both are local fixture metrics. Public relay throughput, cross-device latency and Companion load under a real large player population require separate measurement.

A subsequent nested-TLS relay regression observed two inner TLS handshakes for pairing, coalesced status and 21 requests. That check covers reuse through the relay in a local fixture.

## Release 13 completion sample

The repeat run used the lazy-loaded Players panel and rendered only the latest 160 console rows during unfiltered live follow. Search, pause and export retain access to the bounded history. Results are observed DOM timings and one idle sample series per profile on the same host.

| Metric | Fresh | Returning |
| --- | ---: | ---: |
| Main entry to dashboard row | 255.73 ms | 180.69 ms |
| Idle combined working sets | 442.60 MiB | 435.24 MiB |
| Idle combined CPU | 0.184% | 0.209% |
| Dashboard to console DOM | 21.64 ms | 28.05 ms |
| Render tail of 1,200 messages | 29.12 ms | 47.13 ms |
| Search to matching row | 2.40 ms | 2.40 ms |

The 22-round navigation run recorded one renderer document throughout. From rounds 2 to 22, DOM nodes went from 281 to 280 and listeners from 175 to 173, while collected heap grew from 2.75 to 3.33 MiB and combined working sets from 468.60 to 489.09 MiB. The sample is too short to establish long-session memory stability. The direct connection benchmark observed two handshakes, 0.305 ms median request latency and 0.566 ms p95. The reused-socket transfer medians were 69.82 MiB/s upload and 75.59 MiB/s download over loopback.

## Reproduce

1. Use the same Windows host, desktop size and fixture data before and after changes. Keep background CPU activity comparable.
2. Run `npm.cmd run profile` to build the renderer and measure Electron startup, idle, console processing, authenticated loopback, archive operations and transfers. Keep the generated profile output with the build version and revision.
3. Run several iterations and report a median and spread. For long-running sessions, measure memory, startup, reconnects and navigation after a longer duration.

[Electron harness](../tests/profile.cjs) · [Loopback and archive harness](../tests/profile-io.mjs) · [Transfer harness](../tests/profile-transfer.mjs)
