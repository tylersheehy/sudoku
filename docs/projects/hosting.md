# Free hosting for the Sudoku server

**Checked 2026-12-23** against the providers' published plans. No accounts created, services deployed or live hosting tests performed.

## Decision

Tyler ruled out Railway on 2026-12-23. **He chose Oracle Cloud Always Free the same day.** Follow the [Oracle setup guide](../oracle-setup.md). The Railway notes below are kept only for comparison.

## Original recommendation

Try **Railway Free** first for a small pilot. It has a recurring allowance, a provider address with HTTPS, a persistent volume and Windows management. It can stop serving requests when it runs out of credit. If uninterrupted service is essential, none of the free plans below guarantees it.

The extension only needs an API address. There is no need to build a website or buy a domain. The current C++ server runs one instance with SQLite. Its database must survive sleep, restarts and replacement of the container. A free hosted database using a different engine would require a rewrite.

| Plan after the trial | HTTPS and Windows management | Storage, limits and verdict |
| --- | --- | --- |
| [Railway Free pricing](https://railway.com/pricing) | [Generated domain and automatic TLS](https://docs.railway.com/networking/public-networking). Use the dashboard or the [Windows npm CLI](https://docs.railway.com/cli). | [Free plan](https://docs.railway.com/pricing/free-plan) includes $5 of usage every month, one 0.5 GB volume and up to 0.5 GB RAM per service. Sleeps after 5 to 10 minutes of outbound inactivity. Exhausting credit pauses service until the next cycle and preserves the volume. **Pilot choice.** |
| [Oracle Cloud Always Free pricing](https://www.oracle.com/cloud/free/) | Manage a remote Linux VM from [Cloud Shell in a Windows browser](https://docs.oracle.com/en-us/iaas/Content/API/Concepts/cloudshellintro.htm). Supply the HTTPS proxy and certificate yourself. | [Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) include an AMD micro VM with public IP and 200 GB total block storage across boot and data volumes. Home-region capacity may be unavailable. Oracle may reclaim idle instances. **Possible with more administration.** |
| [Render Free pricing](https://render.com/pricing) | [Managed web service](https://render.com/docs/web-services) with a provider URL, HTTPS and web dashboard. | [Free web services](https://render.com/docs/free) lose local SQLite data on restart, spin-down or redeploy. Persistent disks require paid compute. **Does not fit.** |
| [Koyeb Free pricing](https://www.koyeb.com/pricing) | Browser dashboard and automatic HTTPS. | [Free instance limits](https://www.koyeb.com/docs/reference/instances) exclude persistent volumes. The included SSD is unsuitable for durable saves. **Does not fit.** |

## What the pilot would need

1. Stay on Free after the initial trial. Confirm that the recurring allowance and volume remain available in the dashboard. At [published resource rates](https://docs.railway.com/pricing/plans), a hypothetical full month averaging 0.10 GB RAM and 0.05 vCPU, plus 5 GB outbound traffic and 0.25 GB stored, uses about $2.29. Actual demand is unknown. Track usage and disk space. Retained move logs will grow.
2. Build from the project root with [the Dockerfile path](https://docs.railway.com/builds/dockerfiles) set to `server/Dockerfile`. Route traffic to port 8080. Keep one replica. Mount the [persistent volume](https://docs.railway.com/volumes/reference) at `/data` and verify the container user (UID 10001) can write the database and sidecars there. Confirm [SQLite WAL compatibility](https://www.sqlite.org/wal.html) and test saves through a restart and a redeploy. Store backups elsewhere and rehearse a restore.
3. Verify the proxy before opening to players. [Railway documents X-Real-IP](https://docs.railway.com/networking/public-networking/specs-and-limits). Our server trusts only a single configured peer supplying X-Forwarded-For. Leave forwarding disabled until a stable trusted hop and overwrite behavior are verified. Otherwise players may share limits. Test with two different client networks and a forged header.
4. Check first-request latency after sleep. The preparation worker runs only while the server is awake. A sleeping server can miss midnight and generate a puzzle on demand. Free has no scheduled jobs, so arrange a separate backup schedule.

## Oracle fallback

Oracle [requires card verification](https://www.oracle.com/cloud/free/faq/). Stick to Always Free resources and leave paid upgrades off. A local reverse proxy on the VM can provide the single trusted hop. A public IP can use a free [Let's Encrypt IP certificate](https://letsencrypt.org/2026/03/11/shorter-certs-certbot). It lasts six days, so automate renewal and proxy reloads and monitor failures. A changed IP also requires updating the extension's endpoint. Keep off-machine backups in case of reclamation.
