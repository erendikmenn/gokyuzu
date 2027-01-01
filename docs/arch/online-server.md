# The room server on the internet

One machine in the AWS Local Zone in Istanbul runs the rooms of `docs/arch/online.md`. Everything is made by Terraform (`infra/online/terraform`), so the same files make it again in another account.

| Part | What |
| --- | --- |
| Machine | `c7i.large`, 2 processors, 4 GB, Amazon Linux 2023, in an Auto Scaling group of exactly one: a broken machine, or one whose program has been silent for ten minutes after it once ran, is replaced in a few minutes, and the rooms on it end. A changed setting replaces it too |
| Address | An Elastic IP of the Istanbul network. Each new machine takes it over as it starts, so the name never changes |
| TLS | Caddy, with a Let's Encrypt certificate kept in the bucket |
| Storage | One private S3 bucket in the region: the program, the certificate, the measurements (30 days) |
| Way in | 443, and 80 for the certificate. No SSH: Systems Manager |
| Updates | Security updates every day; on Tuesday night a restart, in an hour when no room is open |
| Warnings | By mail: the rooms do not answer for five minutes; half and nine tenths of the month's budget |

There is no load balancer: a room lives in one machine's memory, and a balancer would send its players to different ones. When one machine is too small, a small directory has to name the machine of each room, and the link leads there.

**Who is let in.** Only pages of the addresses in `origins` (`gate.mjs`), and only members: the page sends the session it signed in with, and the server checks it with the user pool's public keys (`auth.mjs`). The name comes from the account, whatever the page says. `open = true` lets everybody in and is only for measuring the line before the game's pages know the address.

**Members** (`members.tf`, `src/online/{member,door}.js`). An Amazon Cognito user pool keeps an e-mail address and a name; there is no password, a code is sent by mail through Amazon SES. The page talks to the pool by itself and learns from `GET /online` which pool it is, so nothing about it is built into the page. The session lasts an hour and is renewed by the page for 90 days. Signing up, signing in, a new name, signing out and deleting the membership are all in the room's window. The measurements hold the member's number, never the address. At home (`tools/serve.mjs --online`) nobody has to be a member. `tests/fake-pool.mjs` stands in for the pool. A code works for 15 minutes; both mails have our text, the sign-in one by way of `email_mfa_configuration` (Amazon sends its own otherwise), which needs `mfa_configuration = "OPTIONAL"`: nobody has it on. (On a pool that exists already, `account_recovery_setting` has to be applied by itself before that block: provider issue 41049.) When the room server cannot fetch the pool's keys it closes the line instead of refusing the session, and a page whose session is refused renews it once before anybody has to sign in again.

**Before the game is announced widely:** (1) `SignUp` is public and takes a password, so somebody could register a stranger's address with one and hold it after that stranger has confirmed the account; a post-confirmation function that sets a random password closes this (also against switching on MFA for that account, which would end signing in by code). (2) Nothing limits sign-up mails per visitor; a rate rule (AWS WAF, about 6 $ a month) and a regular clean-up of addresses never confirmed do. Until then the `bounces` alarm warns.

**Where the pages find it.** `ROOMS_STAGING` and `ROOMS_PRODUCTION` in `~/.config/gokyuzu/deploy.env` are built into that site's pages (`tools/deploy/rooms.mjs`), and `infra/security/headers_policy.py` lets the pages connect there. Empty: no online button.

## Setting it up

**Once for each account**: `infra/online/terraform/bootstrap` makes the bucket for the state and a fixed limit (a permissions boundary) for the machine's role. Whoever applies needs the rights of an administrator; this is run with the owner's own session.

```
terraform -chdir=infra/online/terraform/bootstrap init -backend-config=path=$HOME/.config/gokyuzu/online-bootstrap.tfstate
terraform -chdir=infra/online/terraform/bootstrap apply -var-file=$HOME/.config/gokyuzu/online.tfvars      # (it warns of values it does not use)
```

The values of one account are in `~/.config/gokyuzu/online.tfvars` (from `online.tfvars.example`) and `~/.config/gokyuzu/online.backend` (`bucket`, `key`, `region`, `profile`), never in the repository. The state is in an S3 bucket of its own with versions and a lock; it holds the warning address, so the bucket is private.

```
export AWS_PROFILE=<profile>
cd infra/online/terraform
terraform init -backend-config=$HOME/.config/gokyuzu/online.backend
terraform plan -var-file=$HOME/.config/gokyuzu/online.tfvars -out=online.plan
terraform apply online.plan
```

The first time, the mail domain comes before the rest, because the pool is refused an address that is not proved: `terraform apply -var-file=… -target=aws_sesv2_email_identity_mail_from_attributes.mail`, put the records of the output `mail_records` into the domain's DNS, wait until SES says *verified*, then apply everything. A new SES account only sends to addresses it knows: ask for production access in the console early, it is answered within about a day.

Do it with `-var running=false` at first: a machine that starts before its name points at it asks for a certificate in vain, and waits longer after each try. Point the host's A record at the output `address` (DNS only, not proxied), apply again without it, and run `tools/online/deploy.sh`. Confirm the mail AWS sends for the warnings. **The budget warns of nothing until the cost allocation tag `project` is active**: it appears in the billing console up to a day after the first apply, is switched on there once, and counts up to a day later.

`running = false` takes the machine away; the address is still paid for. `tools/online/deploy.sh` puts a new version on the machine and refuses while rooms are open.

**Trying it as players have it.** `AWS_PROFILE=… node tools/online/live.mjs https://<host> https://<a page's address> --rooms 3` flies full rooms from one computer: password, bots, marks, a dropped line, sending away, then ping and how late the others are drawn. Its players are members made through the pool's administration (`test-members.mjs`), with addresses nobody has and no mail, removed at the end; `--remove` takes away any that stayed. One address may hold 24 lines and open ten rooms in ten minutes, so three rooms at once, and two runs, are the most from one place.

## Another account

Set up as above with the other account's values, copy `logs/` if the measurements are to go along, move the A record, then empty the bucket and `terraform destroy` in the old one (the pool is protected: `prevent_destroy` and `deletion_protection` are taken out by hand). The certificate is made anew. Members move as a list of addresses and names imported into the new pool; with no passwords to lose, they only sign in once more. Their numbers change.

## Cost

Istanbul, from AWS's price files of December 2026, without tax: machine 78 $, disk 2.8 $, address 3.7 $ a month when it always runs; traffic out 0.09 $ a GB after the account's first 100 GB. A full room sends about 0.45 to 0.65 GB an hour. Members are free up to 10,000 active ones a month; the mails are about 0.1 $ a thousand.

Cities and providers come from [DB-IP](https://db-ip.com) Lite (CC BY 4.0), looked up on the machine.
