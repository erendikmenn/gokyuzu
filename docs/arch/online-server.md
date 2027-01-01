# The room server on the internet

One machine in the AWS Local Zone in Istanbul runs the rooms of `docs/arch/online.md`. Everything is made by Terraform (`infra/online/terraform`), so the same files make it again in another account.

| Part | What |
| --- | --- |
| Machine | `c7i.large`, 2 processors, 4 GB, Amazon Linux 2023, in an Auto Scaling group of exactly one: a broken machine is replaced in a few minutes, and the rooms on it end |
| Address | An Elastic IP of the Istanbul network. Each new machine takes it over as it starts, so the name never changes |
| TLS | Caddy, with a Let's Encrypt certificate kept in the bucket |
| Storage | One private S3 bucket in the region: the program, the certificate, the measurements (30 days) |
| Way in | 443, and 80 for the certificate. No SSH: Systems Manager |
| Warnings | By mail: the rooms do not answer for five minutes; half and nine tenths of the month's budget |

There is no load balancer: a room lives in one machine's memory, and a balancer would send its players to different ones. When one machine is too small, a small directory has to name the machine of each room, and the link leads there.

**Who is let in.** Only pages of the addresses in `origins` (`gate.mjs`), and only members: the page sends the session it signed in with, and the server checks it with the user pool's public keys (`auth.mjs`). The name comes from the account. Without `auth_issuer` the program does not start, except with `open = true`, which is for measuring the line before there are members.

## Setting it up

The values of one account are in `~/.config/gokyuzu/online.tfvars` (from `online.tfvars.example`) and `~/.config/gokyuzu/online.backend` (`bucket`, `key`, `region`, `profile`), never in the repository. The state is in an S3 bucket of its own with versions and a lock; it holds the warning address, so the bucket is private.

```
export AWS_PROFILE=<profile>
cd infra/online/terraform
terraform init -backend-config=$HOME/.config/gokyuzu/online.backend
terraform plan -var-file=$HOME/.config/gokyuzu/online.tfvars -out=online.plan
terraform apply online.plan
```

Then point the host's A record at the output `address` (DNS only, not proxied) and run `tools/online/deploy.sh`. Confirm the mail AWS sends for the warnings. For the budget to see this project alone, activate the cost allocation tag `project` in the billing console once.

`running = false` takes the machine away; the address is still paid for. `tools/online/deploy.sh` puts a new version on the machine and refuses while rooms are open.

## Another account

Set up as above with the other account's values, copy `logs/` if the measurements are to go along, move the A record, then `terraform destroy` in the old one. The certificate is made anew.

## Cost

Istanbul, from AWS's price files of December 2026, without tax: machine 78 $, disk 2.8 $, address 3.7 $ a month when it always runs; traffic out 0.09 $ a GB after the account's first 100 GB. A full room sends about 0.5 GB an hour.

Cities and providers come from [DB-IP](https://db-ip.com) Lite (CC BY 4.0), looked up on the machine.
