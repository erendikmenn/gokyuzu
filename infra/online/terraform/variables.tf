variable "account_id" {
  type        = string
  description = "The only account this may change."
}
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "zone" {
  type        = string
  default     = "eu-central-1-ist-1a"
  description = "A Local Zone, or an availability zone of the region."
}
variable "zone_group" {
  type        = string
  default     = "eu-central-1-ist-1"
  description = "The Local Zone's group, opted in to and used for the address. Empty for an availability zone of the region."
}
variable "name" {
  type    = string
  default = "irtifa-online"
}
variable "instance_type" {
  type    = string
  default = "c7i.large"
}
variable "instance_type_else" {
  type        = string
  default     = "m7i.large"
  description = "Taken only when there is no room for instance_type."
}
variable "disk_gb" {
  type    = number
  default = 20
}
variable "running" {
  type        = bool
  default     = true
  description = "false: no machine, only its disk-less rest (address, storage) is paid."
}
variable "host" {
  type        = string
  description = "The room server's own name, pointed at the address by hand (DNS is not in this account)."
}
variable "origins" {
  type        = list(string)
  description = "Addresses of the game's pages that may open rooms."
}
variable "rooms" {
  type    = number
  default = 10
}
variable "open" {
  type        = bool
  default     = false
  description = "Let pages and tools in without a member's session: only for measuring, before there are members."
}
variable "mail_domain" {
  type        = string
  description = "The domain the codes are sent from."
}
variable "mail_from" {
  type    = string
  default = "kod"
}
variable "signups" {
  type        = number
  default     = 100
  description = "New members, repeated codes and new names in ten minutes, from everywhere together (signup.tf)."
}
variable "bounces" {
  type        = object({ hour = number, day = number, all_hour = number, all_day = number, all_mails = number })
  default     = { hour = 15, day = 25, all_hour = 60, all_day = 100, all_mails = 200 }
  description = "Codes that come back: more than these, when they are also 5 % (4 % in a day) of those and the ones that arrived, and nobody can sign up until somebody opens it again (mail.tf). More than all_hour or all_day addresses, or all_mails mails of several addresses in a day, when they are also 10 %: no code is sent at all."
}
variable "codes" {
  type        = object({ hour = number, day = number })
  default     = { hour = 8, day = 20 }
  description = "Sign-in codes for one address (few.tf)."
}
variable "signups_day" {
  type        = object({ warn = number, close = number })
  default     = { warn = 1000, close = 3000 }
  description = "New members in a day: a mail comes, signing up closes by itself. Raise both before the game is announced (docs/arch/online-server.md)."
}
variable "log_days" {
  type    = number
  default = 30
}
variable "mail" {
  type        = string
  sensitive   = true
  description = "Where warnings go (spending, a server that does not answer)."
}
variable "cost_tag" {
  type        = bool
  default     = false
  description = "Count the costs by the tag `project`, for the budget: true from a day after the first apply (watch.tf)."
}
variable "budget_usd" {
  type    = number
  default = 100
}
variable "caddy_version" {
  type    = string
  default = "2.11.9"
}
variable "caddy_sha512" {
  type        = string
  default     = "0e85544340290a16ce4bfb76fe7d65e9de1bf3a6e67f5ccfff30b30d27ea4c73e078077b7bf3e58ae60b6b12e44327705287059c775bca5782e8ee85ea7edd75"
  description = "Of caddy_<version>_linux_amd64.tar.gz: changed together with the version."
}
