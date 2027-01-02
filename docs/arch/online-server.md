# The room server on the internet

One machine in the AWS Local Zone in Istanbul runs the rooms of `docs/arch/online.md`. Everything is made by Terraform (`infra/online/terraform`), so the same files make it again in another account.

| Part | What |
| --- | --- |
| Machine | `c7i.large`, 2 processors, 4 GB, Amazon Linux 2023, in an Auto Scaling group of exactly one: a broken machine, one whose set-up failed, or one whose program has been silent for ten minutes after it once ran, is replaced in a few minutes, and the rooms on it end. Without room for a `c7i.large` it is an `m7i.large` (somewhat dearer). A changed setting replaces it too |
| Address | An Elastic IP of the Istanbul network. Each new machine takes it over as it starts, so the name never changes |
| TLS | Caddy, with a Let's Encrypt certificate kept in the bucket |
| Storage | One private S3 bucket in the region: the program, the certificate, the measurements (30 days) |
| Way in | 443, and 80 for the certificate. No SSH: Systems Manager |
| Updates | The system's security updates every day; on Tuesday night a restart, in an hour when no room is open. **Not** Caddy (`caddy_version` and `caddy_sha512` in `variables.tf`) and `ws`, which is built into the program: follow their releases |
| Warnings | By mail (tried in January 2027: eleven minutes after the program was stopped, because CloudWatch waits longer where nothing comes at all; the machine was being replaced by then and its successor answered a minute and a half later): the rooms do not answer at their name, or the certificate ends within a week, or the disk is nearly full; mail that comes back or is reported as spam; more than 1,000 sign-ups in a day, sign-ups turned away because there were too many at once, or one that kept a password (below); the program ended by itself and was started again, or the measurements could not be put away; the month's budget used up once, one and a half, two and three times, or expected to go a fifth over |

There is no load balancer: a room lives in one machine's memory, and a balancer would send its players to different ones. When one machine is too small, a small directory has to name the machine of each room, and the link leads there.

**Who is let in.** Only pages of the addresses in `origins` (`gate.mjs`), and only members: the page sends the session it signed in with, and the server checks it with the user pool's public keys (`auth.mjs`). The name comes from the account, whatever the page says. `open = true` lets everybody in and is only for measuring the line before the game's pages know the address.

**Members** (`members.tf`, `src/online/{member,door}.js`). An Amazon Cognito user pool keeps an e-mail address and a name; there is no password, a code is sent by mail through Amazon SES. The page talks to the pool by itself and learns from `GET /online` which pool it is, so nothing about it is built into the page. The session lasts an hour and is renewed by the page for 90 days. Signing up, signing in, a new name, signing out and deleting the membership are all in the room's window. The measurements hold the member's number, never the address. At home (`tools/serve.mjs --online`) nobody has to be a member. `tests/fake-pool.mjs` stands in for the pool. The sign-in code works for 15 minutes, the sign-up one for a day (the page says 15 minutes for both); both mails have our text, the sign-in one by way of `email_mfa_configuration` (Amazon sends its own otherwise), which needs `mfa_configuration = "OPTIONAL"`: nobody has it on. (On a pool that exists already, `account_recovery_setting` has to be applied by itself before that block: provider issue 41049.) When the room server cannot fetch the pool's keys it closes the line instead of refusing the session, and a page whose session is refused renews it once before anybody has to sign in again.

**Who may sign up, and how often** (`signup.tf`). Every address that signs up counts as a member of the month, confirmed or not, and past 10,000 each costs 0.015 $. AWS WAF stands before the pool: in ten minutes 30 calls that send a mail to an address somebody typed (signing up, the code once more, a member's new address; a new name counts too) from one address and 100 from everywhere together (`signups`), 60 that send a member's sign-in code from one address, 200 other calls from one address (a sign-in is two, a renewal one), and no calls but the eight the page makes. Who is over it is told to try again later; members who are signed in already are not touched by the sign-up limits. Calls that fail count too, so four addresses are enough to close signing up for everybody while they go on. Made-up sign-ups without a pause cost about 220 $ a day at 100 every ten minutes, and several times that if they come in bursts, because WAF takes half a minute or more to notice: a mail comes at 1,000 in a day, at 3,000 signing up closes by itself (`codes-flood`), and `signups.mjs close` does it at once. Codes to addresses that exist cost no good name, but they use up the account's mails of the day: a mail comes at 5,000 in a day (`sends`); then `close`, and if they are sign-in codes `close all`. At 25,000 no code is sent any more by itself (`codes-all-sends`). Both count every mail of the account, so another project's mail to very many people stops the codes too: `signups.mjs open --anyway` then. Somebody with many addresses of their own gets around every limit per address. `SignUp` also takes a password, although the page never sends one: whoever registered a stranger's address with one would hold it after that stranger has confirmed the account. So a function (`proved.mjs`) gives every address a password nobody knows when it is proved and again at every sign-in by code, and ends the sessions from before the proof. A mail comes when it fails: its log (`/aws/lambda/irtifa-online-proved`) names the member's number, and `aws cognito-idp admin-set-user-password` with a random one, then `admin-user-global-sign-out`, does by hand what it did not.

**Codes that come back** (`mail.tf`). Amazon stops all mail of an account when too much of it comes back, and other projects may send from the same one. So the codes go out under a name of their own (`irtifa-online-codes`). Amazon looks at each address first (Auto Validation, 0.01 $ a thousand) and holds back the mail to one that is not likely to exist. A function (`count.mjs`) counts what arrived (`Arrived`), what came back (`Back`), what was called spam (`Spam`), and what never arrived without counting against the account (`Lost`: held back by Amazon, refused, a full mailbox). Amazon's own test addresses count as nothing.

Signing up **closes by itself** when more than 15 codes come back in an hour and they are over 5 % of those and the ones that arrived, or 25 in a day and over 4 % (`bounces`), or three are called spam in a day and they are over 0.1 %. Then nobody can sign up, have the sign-up's code sent again, or change their name or address, and the page says so. **Members go on signing in**: their codes go to addresses that were proved, so a stranger who signs up made-up addresses cannot lock them out. A mail says that it happened; another one comes before, at half as many in a day. The function `stop.mjs` does it: it writes those calls into a set of patterns that WAF turns away (`irtifa-online-stopped`), within seconds or at most a few minutes. No `terraform apply` opens it again.

```
AWS_PROFILE=… node tools/online/signups.mjs            # open or closed, and which alarms are still on
AWS_PROFILE=… node tools/online/signups.mjs open       # or close, by hand
AWS_PROFILE=… node tools/online/signups.mjs open codes # the members' codes alone; close all: no code at all
```

Before opening, find the cause and wait until the alarms it names are OK (up to a day after the last one came back): an alarm acts only when it changes, so one that is still on would not close signing up a second time. `open` refuses until then; `--anyway` opens all the same.

**Sign-in codes made to come back.** Somebody can prove many addresses at a domain of their own and then let the sign-in codes bounce. Each address can do that once: it is on Amazon's list of addresses it does not write to from then on. When more than 60 sign-in codes in an hour or 100 in a day come back (`BackIn`), and they are over 10 % of those and all that arrived, **no code is sent at all**, the members' neither (alarms `codes-all-hour`, `codes-all-day`). Made-up addresses never do that: their codes are a sign-up's, known by the mail's subject, and close signing up only. Whoever proves 60 addresses and more can: then members who are not signed in stay out until somebody looks, and the account's other mail is safer, not safe: an account that sends little is soon over Amazon's share, and mails that were taken and come back hours later cannot be stopped. Only an AWS account of its own for the game's mail would keep the other projects out of it. Whoever is signed in stays so and flies on; the pool answers everybody else as if the code had been sent. `signups.mjs open codes` turns the members' codes on again (`open`: signing up too), no `terraform apply` does. Whose they were: `aws sesv2 list-suppressed-destinations --reasons BOUNCE` has the addresses; disable those members.

**Spam reports.** Three in a day close signing up. Those about members' own sign-in codes stop nothing by themselves: a mail comes at 0.1 % and at 0.3 % of the account's mail, then `signups.mjs close all`.

**"No code comes"**, although the page said it was sent: Amazon may have held it back, and the pool does not hear of that. A warning comes when more than five in an hour, and over a tenth of all, are lost that way. The log `/aws/lambda/irtifa-online-count` shows why (`EmailValidationSuppressed`, without addresses), `aws sesv2 get-email-address-insights --email-address …` what Amazon thinks of one address, and `aws sesv2 get-suppressed-destination` whether it is on the account's own list, `delete-suppressed-destination` takes it off.

**Before the game is announced widely:** (0) more than 3,000 sign-ups in a day close signing up (`codes-flood`), also when they are real: raise it with `signups` for that day. (1) nothing clears away addresses that were never confirmed, and a flood of mails to addresses that exist shows only in the number of mails sent. (2) The rooms are few: members at several addresses can hold them all by flying in them (one address holds at most four; who has not moved for 20 minutes is taken out). More rooms (`rooms`) is the answer. (3) `signups` fits today's traffic: 600 in an hour.

**A member who has to go.** Disabling or deleting somebody in the pool keeps them out after an hour at the latest, when the session they have runs out; a flight that is on goes on until its line closes. `systemctl restart online` closes all lines.

**Where the pages find it.** `ROOMS_STAGING` and `ROOMS_PRODUCTION` in `~/.config/gokyuzu/deploy.env` are built into that site's pages (`tools/deploy/rooms.mjs`), and `infra/security/headers_policy.py` lets the pages connect there and to `ROOMS_MEMBERS`, where members sign in. Empty: no online button.

## Setting it up

**The computer it is applied from** needs the AWS CLI too, 2.39 or newer: one setting of the mail is made with it.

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

Do it with `-var running=false` at first: a machine that starts before its name points at it asks for a certificate in vain, and waits longer after each try. Point the host's A record at the output `address` (DNS only, not proxied), apply again without it, and run `tools/online/deploy.sh`. Confirm the mail AWS sends for the warnings. **The budget warns of nothing until the cost allocation tag `project` is active**: up to a day after the first apply AWS's billing knows it (`aws ce list-cost-allocation-tags --tag-keys project`), then `cost_tag = true` in the tfvars and another apply switch it on, and it counts up to a day later. The switch is the whole account's: `cost_tag = false` and `terraform destroy` turn it off for everything that has the tag.

`running = false` takes the machine away; the address is still paid for. `tools/online/deploy.sh` puts a new version on the machine and refuses while rooms are open. A version that does not answer within 20 seconds gives way to the one before it, on the machine and in the bucket; older ones are in `releases/old/` for 30 days: copy one over `releases/server.mjs` and run `/usr/local/bin/online-update` through Systems Manager.

**When the warning mail comes:** look at `https://<host>/health` first, then `journalctl -u online -u caddy` through Systems Manager. The program's own journal of a machine that was replaced is in `logs/journal/`. Ending the instance by hand ends the rooms on it and nothing else: a new one takes its place.

**Trying it as players have it.** `AWS_PROFILE=… node tools/online/live.mjs https://<host> https://<a page's address> --rooms 3` flies full rooms from one computer: password, bots, marks, a dropped line, sending away, then ping and how late the others are drawn. Its players are members made through the pool's administration (`test-members.mjs`), with addresses nobody has and no mail, removed at the end; `--remove` takes away any that stayed. One address may hold 40 lines and four rooms, and open ten rooms in ten minutes.

**How many rooms it holds.** `tools/online/load.mjs`, bundled and run on the machine itself in January 2027 next to the players it made: ten full rooms (80 players) took 15 % of one of its two processors, a step at most 1.8 ms of the 8.3 there are, 1.3 MB a second going out, and every player got the others' places within 9 ms (the program's own beat). Caddy, which was not in that, needs somewhat more than the program. So `rooms` can be raised; what grows with it is the traffic's cost.

## Another account

Set up as above with the other account's values and `-var running=false`, copy `logs/` and `certificate/` into the new bucket **before** the first machine starts (it reads them only then, and writes its own over them later), move the A record, start the machine, then empty the bucket and `terraform destroy` in the old one (the pool is protected: `prevent_destroy` and `deletion_protection` are taken out by hand). Members move as a list of addresses and names imported into the new pool; with no passwords to lose, they only sign in once more. Their numbers change.

## Cost

Istanbul, from AWS's price files of December 2026, without tax: machine 78 $, disk 2.8 $, address 3.7 $ a month when it always runs; the counts of the codes at most 1.2 $ and their alarms 1.8 $, WAF 10 $ (7.3 $ from February 2027, when AWS changes its prices), and 0.6 $ for each million calls of the pool. Together about 98 $ in January, 95 $ after. Traffic out is 0.09 $ a GB after the account's first 100 GB. A full room sends about 0.45 to 0.7 GB an hour. Members are free up to 10,000 a month, everybody counted who signed up, signed in or was renewed in it; each one more is 0.015 $, so 20,000 cost 150 $; the mails are about 0.1 $ a thousand.

Cities and providers come from [DB-IP](https://db-ip.com) Lite (CC BY 4.0), looked up on the machine. The files are new every month and have no published checksum, so they cannot be pinned: they are fetched over TLS by a service that runs as the rooms' user, may write to their folder only and cannot reach the machine's AWS rights; they are data, and one that cannot be read leaves the cities empty.
