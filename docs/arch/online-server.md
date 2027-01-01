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

**Who is let in.** Only pages of the addresses in `origins` (`gate.mjs`), and only members: the page sends the session it signed in with, and the server checks it with the user pool's public keys (`auth.mjs`). The name comes from the account, whatever the page says. `open = true` lets everybody in and is only for measuring the line before the game's pages know the address.

**Members** (`members.tf`, `src/online/{member,door}.js`). An Amazon Cognito user pool keeps an e-mail address and a name; there is no password, a code is sent by mail through Amazon SES. The page talks to the pool by itself and learns from `GET /online` which pool it is, so nothing about it is built into the page. The session lasts an hour and is renewed by the page for 90 days. Signing up, signing in, a new name, signing out and deleting the membership are all in the room's window. The measurements hold the member's number, never the address. At home (`tools/serve.mjs --online`) nobody has to be a member. `tests/fake-pool.mjs` stands in for the pool.

**Where the pages find it.** `ROOMS_STAGING` and `ROOMS_PRODUCTION` in `~/.config/gokyuzu/deploy.env` are built into that site's pages (`tools/deploy/rooms.mjs`), and `infra/security/headers_policy.py` lets the pages connect there. Empty: no online button.

## Setting it up

The values of one account are in `~/.config/gokyuzu/online.tfvars` (from `online.tfvars.example`) and `~/.config/gokyuzu/online.backend` (`bucket`, `key`, `region`, `profile`), never in the repository. The state is in an S3 bucket of its own with versions and a lock; it holds the warning address, so the bucket is private.

```
export AWS_PROFILE=<profile>
cd infra/online/terraform
terraform init -backend-config=$HOME/.config/gokyuzu/online.backend
terraform plan -var-file=$HOME/.config/gokyuzu/online.tfvars -out=online.plan
terraform apply online.plan
```

The first time, the mail domain comes before the rest, because the pool is refused an address that is not proved: `terraform apply -var-file=… -target=aws_sesv2_email_identity_mail_from_attributes.mail`, put the records of the output `mail_records` into the domain's DNS, wait until SES says *verified*, then apply everything. A new SES account only sends to addresses it knows: ask for production access in the console early, it is answered within about a day.

Then point the host's A record at the output `address` (DNS only, not proxied) and run `tools/online/deploy.sh`. Confirm the mail AWS sends for the warnings. For the budget to see this project alone, activate the cost allocation tag `project` in the billing console once.

`running = false` takes the machine away; the address is still paid for. `tools/online/deploy.sh` puts a new version on the machine and refuses while rooms are open.

## Another account

Set up as above with the other account's values, copy `logs/` if the measurements are to go along, move the A record, then `terraform destroy` in the old one (the pool is protected: `prevent_destroy` and `deletion_protection` are taken out by hand). The certificate is made anew. Members move as a list of addresses and names imported into the new pool; with no passwords to lose, they only sign in once more. Their numbers change.

## Cost

Istanbul, from AWS's price files of December 2026, without tax: machine 78 $, disk 2.8 $, address 3.7 $ a month when it always runs; traffic out 0.09 $ a GB after the account's first 100 GB. A full room sends about 0.45 to 0.65 GB an hour. Members are free up to 10,000 active ones a month; the mails are about 0.1 $ a thousand.

Cities and providers come from [DB-IP](https://db-ip.com) Lite (CC BY 4.0), looked up on the machine.
